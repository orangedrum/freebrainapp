import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";
import { getDefaultRouteForRole } from "@/components/auth/RoleGuards";
import { isProRole } from "@/lib/roles";

// Single source of truth for the Pro role list lives in lib/roles.ts
// (shared with the profile/caregiver gates); re-exported here because
// existing tests and callers import it from ProGuard.
export { isProRole };

/**
 * ProGuard: gates FreeBrain Pro routes behind a Pro role.
 *
 * Mirrors ProtectedRoute (auth + pending-onboarding bounce) but swaps the
 * role check for Pro roles. Admins may enter for testing — same policy as
 * RoleTesting.
 *
 * Subscription-status gating activates in Phase 4 (billing wiring). Until
 * then flag + role are the only gates, because no subscriptions exist yet.
 */
export const ProGuard = ({ children }: { children: React.ReactNode }) => {
  const { session, isLoading, userRole, isAdmin } = useAuth();

  if (isLoading) {
    return <BrainFactLoader isLoading={isLoading} />;
  }

  if (!session) {
    if (sessionStorage.getItem("fb_signed_out") === "true") {
      sessionStorage.removeItem("fb_signed_out");
      return <Navigate to="/auth" replace />;
    }
    // Sign-in, NOT consumer onboarding: everyone under /pro/account is a
    // facility director/faculty (or an admin testing) — role selection is
    // the wrong audience. The magic link lands them on /pro/account via
    // getDefaultRouteForRole (plan 2.7, admin-provisioned directors).
    return <Navigate to="/auth" replace />;
  }

  const hasPending = !!localStorage.getItem("pendingOnboarding");
  if (hasPending) {
    return <Navigate to="/onboarding" replace />;
  }

  if (!isProRole(userRole) && !isAdmin) {
    return <Navigate to={getDefaultRouteForRole(userRole)} replace />;
  }

  return <DashboardLayout>{children}</DashboardLayout>;
};
