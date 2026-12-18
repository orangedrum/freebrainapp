import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";
import { getDefaultRouteForRole } from "@/components/auth/RoleGuards";

/**
 * Roles allowed into Pro routes (AGENTS.md §13.3, docs/ROLES.md).
 * `managed_freebrainer` is intentionally absent — hosted residents have no login.
 * Identifiers are `b2b_*` since migrations 63a/63b (docs/ROLES.md §1).
 */
const PRO_ROLES = ["b2b_director", "b2b_faculty", "b2b_trainer"];

/** Whether a role string is a FreeBrain Pro role. */
export const isProRole = (role: string | null): boolean =>
  !!role && PRO_ROLES.includes(role);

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
