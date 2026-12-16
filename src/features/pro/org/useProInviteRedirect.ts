import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { listMyPendingInvites } from "@/features/pro/org/orgInvites";

/**
 * Sends a signed-in stranger with a pending Pro seat to the accept screen.
 *
 * WHY THIS EXISTS — the invite link is not reliable, and must not be.
 *
 * A magic link carries its destination in `redirect_to`. If that link lands
 * anywhere else — the plain sign-in screen (`Auth.tsx` sends origin only), a
 * stale bundle, a different host — the path is gone, and the user falls into
 * consumer onboarding where a faculty seat has no way forward at all. We hit
 * the same class of bug with the parent/child flow and fixed it by stuffing
 * params into the link; that only moves the fragility around.
 *
 * Here the intent already lives in the database: `org_invites` has a row for
 * this exact email (RLS-scoped, plus a client-side filter). Reading it makes
 * the flow independent of host AND path — no extra Supabase URL allowlist
 * entries, no token in the URL, nothing to keep in sync.
 *
 * Runs from the onboarding orchestrator, which is where every role-less,
 * not-yet-onboarded session ends up.
 */
export function useProInviteRedirect(): void {
  const navigate = useNavigate();
  const location = useLocation();
  const { session, user, userRole } = useAuth();

  useEffect(() => {
    // Already somewhere else, already holding a role, or signed out → nothing
    // to accept. `userRole` also stops this after the seat is accepted.
    if (!session || userRole || location.pathname === "/pro/join") return;

    let cancelled = false;
    void listMyPendingInvites(user?.email ?? "").then(({ invites }) => {
      if (cancelled || invites.length === 0) return;
      console.warn("[FB-DEBUG] useProInviteRedirect: pending Pro seat found — routing to /pro/join");
      navigate("/pro/join", { replace: true });
    });

    return () => {
      cancelled = true;
    };
  }, [session, user, userRole, location.pathname, navigate]);
}
