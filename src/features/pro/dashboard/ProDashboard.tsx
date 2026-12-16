import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router-dom";
import { Users, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { hasSeenB2bWelcome } from "@/features/pro/onboarding/b2bWelcomeFlag";
import { FacultyInvite } from "@/features/pro/org/FacultyInvite";

/**
 * Pro dashboard — the landing screen after org creation (`/pro/account`).
 *
 * Phase 2.1 ships the shell: which org am I, and what role do I hold.
 * Step 2.4 adds the residents list + statuses and the org points summary,
 * reusing `daily_checkins` / `managed_checkins` — no data logic here yet.
 *
 * Gated by ProGuard (a `b2b_*` role, or Platform Admin) — see App.tsx.
 * Subscription-status gating activates in Phase 4 (billing wiring).
 */
export function ProDashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { org, isLoading } = useCurrentOrg();

  if (isLoading && !org) {
    return <BrainFactLoader isLoading={isLoading} />;
  }

  // A Pro member who has never seen the welcome gets it before the dashboard —
  // the automatic half of the flow (ProJoin is the other, for fresh invites).
  if (user && !hasSeenB2bWelcome(user.id)) {
    return <Navigate to="/pro/account/welcome" replace />;
  }

  if (!org) {
    return (
      <div className="mx-auto max-w-lg space-y-4 pb-20 text-center">
        <h1 className="text-3xl font-heading font-bold">
          {t("proDash.noOrg", "You don't have an organization yet.")}
        </h1>
        <Button asChild className="gap-2">
          <Link to="/pro/account/setup">
            {t("proDash.createCta", "Create organization")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
        <LegacyProLink />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-heading font-bold">{org.name}</h1>
          <Badge variant="secondary" className="mt-1">
            {t(`roles.${org.role}`, org.role)}
          </Badge>
        </div>
        <LegacyProLink />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            {t("proDash.residentsTitle", "Residents")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {t("proDash.residentsEmpty", "No residents yet.")}
          </p>
        </CardContent>
      </Card>

      {/* Seat invites (step 2.2). Renders null for non-directors — the
          panel's reads are RLS-scoped to is_org_director anyway. */}
      <FacultyInvite />
    </div>
  );
}

/**
 * Bridge back to the legacy BrainLover Pro dashboard at `/pro` (roster,
 * facility overview, sub-accounts). Role `pro` now lands on `/pro/account`,
 * so without this link those screens would only be reachable by URL.
 */
function LegacyProLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/pro"
      className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
    >
      {t("proDash.legacyLink", "Go to Pro dashboard")}
    </Link>
  );
}
