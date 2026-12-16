import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";

/**
 * Invite landing pages an invitee may load BEFORE they hold a role or have
 * finished onboarding — granting both is the entire purpose of them. One list,
 * consulted by every check that would otherwise bounce the invitee into the
 * consumer flow: without `/pro/join` here, a fresh faculty seat was redirected
 * to role selection before the accept button could ever render.
 */
const INVITE_LANDING_PATHS = new Set(["/join", "/pro/join"]);
const isInviteLanding = (pathname: string): boolean => INVITE_LANDING_PATHS.has(pathname);

/**
 * Returns the default home path based on the user's role.
 */
export const getDefaultRouteForRole = (role: string | null): string => {
  if (role === "caregiver" || role === "brainlover") {
    return "/caregiver";
  }
  if (role === "pro") {
    return "/pro";
  }
  // FreeBrain Pro (B2B) — the org dashboard is home. Without this a
  // non-admin director bounced out of a Pro route landed on the FreeBrainer
  // overview instead of their organization.
  if (role && role.startsWith("b2b_")) {
    return "/pro/account";
  }
  // FreeBrainer — dashboard is now the Overview page
  return "/overview";
};

/**
 * OnboardingRoute: Displays the onboarding flow unless user is already authenticated
 * and has completed onboarding, in which case it redirects them to their role's home page.
 */
export const OnboardingRoute = ({ children }: { children: React.ReactNode }) => {
  const { t } = useTranslation();
  const { session, isLoading, onboardingCompleted, userRole, isAdmin } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <BrainFactLoader isLoading={isLoading} />;
  }

  // If the user is joining via a parent invite link, first-time parents stay on
  // /onboarding regardless of anything else — the invite flow must run.
  // BUT a parent who already completed (role + flag set, no pending) must go
  // to their dashboard: otherwise every re-clicked invite link restarts
  // onboarding from step 2, which is the "over and over" loop.
  const isParentInvite = new URLSearchParams(location.search).get("kind") === "parent_invite";

  // If there's a pendingOnboarding in localStorage, the user hasn't truly
  // finished onboarding yet (sub-account creation may have failed). Let them
  // stay on the onboarding page so the useEffect can re-process it.
  const hasPending = !!localStorage.getItem("pendingOnboarding");

  // Admins can always access onboarding to test the flow.
  // Non-admins are redirected if they've already completed onboarding
  // AND there's no pending onboarding to resume.
  // Exception: FRESH parent invite links stay on /onboarding so the invite
  // flow can complete. Completed parents (no pending) go to their dashboard.
  const isFreshParentInvite = isParentInvite && !onboardingCompleted;
  if (session && onboardingCompleted && userRole && !isAdmin && !hasPending && !isFreshParentInvite) {
    return <Navigate to={getDefaultRouteForRole(userRole)} replace />;
  }

  return <>{children}</>;
};

/**
 * ProtectedRoute: Enforces authentication and onboarding completion.
 * Renders DashboardLayout around protected child components.
 */
export const ProtectedRoute = ({
  children,
  index,
}: {
  children?: React.ReactNode;
  index?: boolean;
}) => {
  const { t } = useTranslation();
  const { session, isLoading, userRole, onboardingCompleted } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <BrainFactLoader isLoading={isLoading} />;
  }

  if (!session) {
    // If the user explicitly signed out, send them to /auth (not /onboarding)
    if (sessionStorage.getItem("fb_signed_out") === "true") {
      sessionStorage.removeItem("fb_signed_out");
      return <Navigate to="/auth" replace />;
    }
    return <Navigate to="/onboarding" replace />;
  }

  // If there's a pending onboarding (sub-account creation failed), send them
  // back to onboarding so the useEffect can re-process it.
  const hasPending = !!localStorage.getItem("pendingOnboarding");
  if (hasPending && !isInviteLanding(location.pathname)) {
    return <Navigate to="/onboarding" replace />;
  }

  // Redirect to onboarding if incomplete (except when explicitly joining via invite link)
  if ((userRole === null || !onboardingCompleted) && !isInviteLanding(location.pathname)) {
    return <Navigate to="/onboarding" replace />;
  }

  if (index) {
    const targetPath = getDefaultRouteForRole(userRole);
    // Always redirect from the index route to the role-specific dashboard
    return <Navigate to={targetPath} replace />;
  }

  return <DashboardLayout>{children}</DashboardLayout>;
};
