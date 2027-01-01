import { createContext, useContext, useEffect, useRef, useState } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase, purgeStaleStoredSession } from "@/lib/supabase";
import { withTimeout } from "@/lib/withTimeout";
import i18n from "@/lib/i18n";

type AuthContextType = {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  userRole: string | null;
  onboardingCompleted: boolean;
  setUserRole: (role: string | null) => void;
  isAdmin: boolean;
  isTestingMode: boolean;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [userRole, setUserRoleState] = useState<string | null>(localStorage.getItem('dev_role_override'));
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  // True once role data has been definitively read (even if the answer is
  // "no role"). Guards the retry effect below: a session without resolved
  // role data strands users at onboarding step 1 with zero indication.
  const roleResolvedRef = useRef(false);
  const roleRetryRef = useRef(0);

  const isTestingMode = isAdmin && !!localStorage.getItem('dev_role_override') && localStorage.getItem('dev_role_override') !== 'admin';

  const setUserRole = (role: string | null) => {
    if (role) {
      localStorage.setItem('dev_role_override', role);
    } else {
      localStorage.removeItem('dev_role_override');
    }
    setUserRoleState(role);
  };

  useEffect(() => {
    const isDevBypass = localStorage.getItem('dev_bypass_auth') === 'true';
    if (isDevBypass) {
      // Clear any signed-out flag — dev bypass user is authenticated
      sessionStorage.removeItem('fb_signed_out');
      const mockUser = { id: 'dev-user-id', email: 'jeankaluza@gmail.com' } as User;
      const mockSession = {
        user: mockUser,
        access_token: 'dev-token',
        refresh_token: 'dev-refresh',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: 'bearer'
      } as Session;
      setSession(mockSession);
      setUser(mockUser);
      // Dev bypass user is always admin — even when role-switching
      setIsAdmin(true);
      setOnboardingCompleted(true);
      const override = localStorage.getItem('dev_role_override');
      setUserRoleState(override || 'admin');
      setIsLoading(false);
      return;
    }

    // Any rejection anywhere above (corrupt storage, aborted request,
    // failed user fetch) must still release the loader — otherwise the app
    // sits on the loading screen forever with zero indication.
    // getSession() itself can pend forever (stale refresh against a stalled
    // network), which used to freeze the loader with zero output — the last
    // uncovered hang in this file. Time it out; on timeout, purge a possibly
    // poisoned token and retry ONCE fresh (a magic-link hash in the URL then
    // processes cleanly); only then degrade to signed-out.
    (async () => {
    try {
      let sessRes = await withTimeout<{ data: { session: Session | null } }>(
        supabase.auth.getSession(),
        12000,
        "init getSession"
      );
      // Purge + retry ONLY with fresh credentials incoming (discarding
      // storage is safe then — the hash provides the new session). Never
      // on a merely-slow read: that would delete a valid session.
      const hashHasCredentials =
        typeof window !== "undefined" && /access_token=|error_description=/.test(window.location.hash);
      if (!sessRes.ok && hashHasCredentials) {
        purgeStaleStoredSession();
        sessRes = await withTimeout<{ data: { session: Session | null } }>(
          supabase.auth.getSession(),
          8000,
          "init getSession retry"
        );
      }
      if (!sessRes.ok) {
        console.warn("[FB-DEBUG] Auth init getSession timed out; continuing signed-out.");
        setSession(null);
        setUser(null);
        setIsLoading(false);
        return;
      }
      const { data: { session } } = sessRes.value;
      if (session) {
        // Clear the signed-out flag — user has a valid session
        sessionStorage.removeItem('fb_signed_out');
        // getUser() can PEND forever (observed in Safari) — a bare await
        // would freeze the loader with zero output. Time it out and degrade
        // gracefully (keep the session, skip enrichment) instead. Never sign
        // out on timeout: slowness is not invalidity.
        const userRes = await withTimeout<{ data: { user: User | null }; error: { message: string } | null }>(
          supabase.auth.getUser(),
          12000,
          "init getUser"
        );
        if (!userRes.ok) {
          console.warn("[FB-DEBUG] Auth init getUser timed out; continuing degraded (session kept, role will fill in).");
          setSession(session);
          setUser(session.user);
          setIsLoading(false);
          return;
        }
        const { data: authData, error: authErr } = userRes.value;
        if (authErr || !authData?.user) {
          console.warn("Stale session detected (user removed in DB reset). Auto signing out.");
          await supabase.auth.signOut();
          localStorage.removeItem('dev_bypass_auth');
          setSession(null);
          setUser(null);
          setIsLoading(false);
          return;
        }
        setSession(session);
        setUser(session.user);
        await fetchUserRole(session.user.id, session.user.email || '');
      } else {
        setSession(null);
        setUser(null);
      }
      setIsLoading(false);
    } catch (e) {
      console.error("[FB-DEBUG] Auth init failed; releasing loader so the app can recover:", e);
      setSession(null);
      setUser(null);
      setIsLoading(false);
    }
    })();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      // finally{} guarantees the loader releases even if a fetch throws.
      try {
      if (session && event !== 'SIGNED_OUT') {
        // Clear the signed-out flag — user has authenticated
        sessionStorage.removeItem('fb_signed_out');
        const userRes = await withTimeout<{ data: { user: User | null }; error: { message: string } | null }>(
          supabase.auth.getUser(),
          12000,
          "listener getUser"
        );
        if (!userRes.ok) {
          console.warn("[FB-DEBUG] Auth listener getUser timed out; continuing degraded.");
          setSession(session);
          setUser(session.user);
          return;
        }
        const { data: authData, error: authErr } = userRes.value;
        if (authErr || !authData?.user) {
          console.warn("Stale auth session on state change. Auto signing out.");
          await supabase.auth.signOut();
          localStorage.removeItem('dev_bypass_auth');
          setSession(null);
          setUser(null);
          setUserRoleState(null);
          setIsLoading(false);
          return;
        }
        setSession(session);
        setUser(session.user);
        await fetchUserRole(session.user.id, session.user.email || '');
      } else if (!session) {
        setSession(null);
        setUser(null);
        setUserRoleState(null);
      }
      } finally {
        setIsLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchUserRole = async (userId: string, email: string) => {
    if (localStorage.getItem('dev_bypass_auth') === 'true') {
      setIsAdmin(true);
      setOnboardingCompleted(true);
      const override = localStorage.getItem('dev_role_override');
      setUserRoleState(override || 'admin');
      roleResolvedRef.current = true;
      return;
    }

    const { data: roleData, error: roleError } = await supabase.from('user_roles').select('role').eq('user_id', userId) as { data: any[] | null, error: any };
    if (roleError) console.error("🚨 AuthContext: Error fetching user role:", roleError);
    console.warn("[FB-DEBUG] AuthContext: Fetched roleData:", roleData);

    const { data: profileData, error: profileError } = await supabase.from('profiles').select('onboarding_completed').eq('user_id', userId).maybeSingle() as { data: any | null, error: any };
    if (profileError) console.error("🚨 AuthContext: Error fetching profile:", profileError);
    console.warn("[FB-DEBUG] AuthContext: Fetched profileData:", profileData);

    // FreeBrain Pro members arrive with their identity already proven by
    // accept_org_invite() (org + role + verified email) and have no consumer
    // profile to fill in. Treating them as un-onboarded bounced every b2b_*
    // user into the consumer role-selection flow the moment they touched a
    // ProtectedRoute. Single read point — never branch this inside a component.
    const holdsProRole = Array.isArray(roleData) &&
      roleData.some((r: any) => String(r?.role ?? '').startsWith('b2b_'));

    if (roleError) {
      console.error('Error fetching role:', roleError);
      return;
    }
    // Definitive read (even "no role") — the retry effect below stands down.
    roleResolvedRef.current = true;

    if (profileData) {
      setOnboardingCompleted(!!profileData.onboarding_completed || holdsProRole);

      // Restore saved language preference from DB on login
      // Only if the user hasn't explicitly set it this session
      const dbLocale = (profileData as any).locale;
      if (dbLocale && !sessionStorage.getItem("lang_user_set")) {
        const cachedLang = (localStorage.getItem("i18nextLng") || "en").split("-")[0];
        if (dbLocale !== cachedLang) {
          i18n.changeLanguage(dbLocale);
        }
      }
    } else if (holdsProRole) {
      // No consumer profile exists at all — the Pro seat is the whole identity.
      setOnboardingCompleted(true);
    }
    
    const isAdminUser = email.toLowerCase() === 'jeankaluza@gmail.com';
    setIsAdmin(isAdminUser);

    const override = localStorage.getItem('dev_role_override');
    
    // Only allow role overrides for admins
    if (override && !isAdminUser) {
      localStorage.removeItem('dev_role_override');
    }

    // Admin role override ALWAYS wins — never clobber it with DB role
    if (override && isAdminUser) {
      setUserRoleState(override);
      return;
    }

    if (roleData && roleData.length > 0) {
      const adminRole = roleData.find(r => (r as any).role === 'admin');
      // Multi-row precedence (docs/ROLES.md §6): admin always wins; without an
      // admin row a Pro seat (b2b_*) beats legacy/default rows. A new signup
      // carries a trigger-created 'user' row, so taking roleData[0] resolved a
      // freshly accepted faculty as 'user' and ProGuard bounced them out of
      // /pro/account/welcome on the very next render.
      const proRole = roleData.find(r => String((r as any).role ?? '').startsWith('b2b_'));
      setUserRoleState(adminRole ? 'admin' : proRole ? (proRole as any).role : (roleData[0] as any).role);
    } else {
      setUserRoleState(null);
    }
  };

    // fetchUserRole is now called during auth state initialization

  const refreshRole = async () => {
    if (user) await fetchUserRole(user.id, user.email || '');
  };

  const signOut = async () => {
    localStorage.removeItem('dev_role_override');
    sessionStorage.removeItem('lang_user_set');
    // Set flag so ProtectedRoute redirects to /auth (not /onboarding) after sign-out
    sessionStorage.setItem('fb_signed_out', 'true');
    if (localStorage.getItem('dev_bypass_auth') === 'true') {
      localStorage.removeItem('dev_bypass_auth');
      setSession(null);
      setUser(null);
      return;
    }
    await supabase.auth.signOut();
  };

  // Bounded role retry: any path that leaves a live session without resolved
  // role data (degraded timeouts, transient failures) retries until it
  // resolves. Without this, guards see userRole null + flag false forever
  // and pin completed users at onboarding step 1 with zero indication.
  useEffect(() => {
    if (!session?.user) {
      roleResolvedRef.current = false;
      roleRetryRef.current = 0;
      return;
    }
    if (roleResolvedRef.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attempt = async () => {
      if (cancelled || roleResolvedRef.current || roleRetryRef.current >= 12) return;
      roleRetryRef.current++;
      try {
        await fetchUserRole(session.user.id, session.user.email || '');
      } catch (e) {
        console.warn("[FB-DEBUG] Role retry failed; will retry…", e);
      }
      if (!cancelled && !roleResolvedRef.current && roleRetryRef.current < 12) {
        timer = setTimeout(attempt, 5000);
      }
    };
    timer = setTimeout(attempt, 3000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  return (
    <AuthContext.Provider value={{ session, user, isLoading, userRole, onboardingCompleted, setUserRole, isAdmin, isTestingMode, signOut, refreshRole }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
