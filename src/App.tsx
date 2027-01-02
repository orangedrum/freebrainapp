import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { OnboardingRoute, ProtectedRoute } from "@/components/auth/RoleGuards";
import { ProGuard } from "@/components/auth/ProGuard";

import { lazy, Suspense, useEffect } from "react";
import { usePWAUpdate } from "@/hooks/usePWAUpdate";
import { initBadgeClearOnVisible } from "@/lib/pushSubscriptions";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";

// ── Route-level code splitting (plan 3.5) ──
// Every page loads on demand so the initial shell stays small: free-tier
// users never download Pro/admin code (AGENTS.md §13 bundle hygiene) and
// the single 702 kB gzip chunk splits into a shared core + per-route
// chunks. Named-export pages map through `.then` to satisfy lazy's
// `{ default }` contract. AuthContext, guards, and the PWA manager stay
// eager — they must run before any route renders.
const Auth = lazy(() => import("./pages/Auth"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Overview = lazy(() => import("./pages/Overview"));
const Support = lazy(() => import("./pages/Support"));
const Community = lazy(() => import("./pages/Community"));
const Profile = lazy(() => import("./pages/Profile"));
const BrainLoverDashboard = lazy(() => import("./pages/BrainLoverDashboard"));
const BrainLoverUpdates = lazy(() => import("./pages/BrainLoverUpdates"));
const BrainLoverProDashboard = lazy(() => import("./pages/BrainLoverProDashboard"));
const RoleTesting = lazy(() => import("./pages/RoleTesting"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const JoinTeam = lazy(() => import("./pages/JoinTeam"));
const NotFound = lazy(() => import("./pages/NotFound"));
const OrgCreation = lazy(() =>
  import("./features/pro/org/OrgCreation").then((m) => ({ default: m.OrgCreation }))
);
const ReferralClaim = lazy(() => import("./pages/ReferralClaim"));
const ProJoin = lazy(() =>
  import("./pages/ProJoin").then((m) => ({ default: m.ProJoin }))
);
const B2bWelcome = lazy(() =>
  import("./features/pro/onboarding/B2bWelcome").then((m) => ({ default: m.B2bWelcome }))
);
const ProDashboard = lazy(() =>
  import("./features/pro/dashboard/ProDashboard").then((m) => ({ default: m.ProDashboard }))
);

const queryClient = new QueryClient();

/**
 * Mounts the silent-update listeners (controllerchange → reload-or-defer,
 * foreground + interval update checks) and clears the app-icon badge while
 * the app is open. Renderless — see usePWAUpdate + pushSubscriptions.
 */
function PWAUpdateManager() {
  usePWAUpdate();
  useEffect(() => {
    initBadgeClearOnVisible();
  }, []);
  return null;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <PWAUpdateManager />
        {/* Suspense boundary for the lazy route chunks (3.5). Reuses the
            branded BrainFactLoader — its 400ms grace period means fast
            chunk loads never flash a loader. */}
        <Suspense fallback={<BrainFactLoader isLoading />}>
          <Routes>
            {/* Bare routes — no DashboardLayout chrome */}
            <Route path="/auth" element={<Auth />} />
            {/* Referral claim landing (Phase 4) — PUBLIC by design: referred
                directors arrive signed-out with ?ref=CODE. */}
            <Route path="/referral-claim" element={<ReferralClaim />} />
            <Route
              path="/onboarding"
              element={
                <OnboardingRoute>
                  <Onboarding />
                </OnboardingRoute>
              }
            />

            {/* Dashboards — ProtectedRoute renders DashboardLayout (sidebar + bottom nav) */}
            <Route path="/" element={<ProtectedRoute index />} />
            {/* Invite landing — intentionally PUBLIC (no ProtectedRoute).
                Invitees click magic links with no session yet; the guard used to
                bounce them to bare /onboarding, destroying the invite context
                before JoinTeam could recover it. JoinTeam handles both cases
                internally (!user → forwards the full intent to /onboarding). */}
            <Route path="/join" element={<JoinTeam />} />
            <Route
              path="/overview"
              element={
                <ProtectedRoute>
                  <Overview />
                </ProtectedRoute>
              }
            />
            <Route
              path="/support"
              element={
                <ProtectedRoute>
                  <Support />
                </ProtectedRoute>
              }
            />
            <Route
              path="/community"
              element={
                <ProtectedRoute>
                  <Community />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Profile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/caregiver"
              element={
                <ProtectedRoute>
                  <BrainLoverDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/updates"
              element={
                <ProtectedRoute>
                  <BrainLoverUpdates />
                </ProtectedRoute>
              }
            />
            {/* Legacy BrainLover Pro dashboard — a CONSUMER feature for
                professional caregivers (`profiles.caregiver_type =
                'professional'`, role `pro`). Not a B2B route, so it stays on
                ProtectedRoute. The B2B surfaces live under /pro/account. */}
            <Route
              path="/pro"
              element={
                <ProtectedRoute>
                  <BrainLoverProDashboard />
                </ProtectedRoute>
              }
            />
            {/* FreeBrain Pro (B2B) — nests under /pro/account so the legacy
                BrainLover Pro dashboard at /pro keeps working untouched.
                ProGuard: a b2b_* role (or Platform Admin) is required. */}
            <Route
              path="/pro/account"
              element={
                <ProGuard>
                  <ProDashboard />
                </ProGuard>
              }
            />
            {/* Setup stays on ProtectedRoute, NOT ProGuard: a first-time
                director has no b2b_* role yet — OrgCreation is what creates it. */}
            <Route
              path="/pro/account/setup"
              element={
                <ProtectedRoute>
                  <OrgCreation />
                </ProtectedRoute>
              }
            />
            {/* Invitee acceptance (step 2.2). ProtectedRoute, NOT ProGuard: the
                invitee holds no b2b_* role until accept_org_invite() writes it. */}
            <Route
              path="/pro/join"
              element={
                <ProtectedRoute>
                  <ProJoin />
                </ProtectedRoute>
              }
            />
            {/* Pro member welcome — the B2B counterpart of the invited BrainLover
                onboarding. ProGuard, so a brand-new faculty who holds no consumer
                profile (and therefore fails ProtectedRoute's onboarding check)
                still reaches it. */}
            <Route
              path="/pro/account/welcome"
              element={
                <ProGuard>
                  <B2bWelcome />
                </ProGuard>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/role-testing"
              element={
                <ProtectedRoute>
                  <RoleTesting />
                </ProtectedRoute>
              }
            />

            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;