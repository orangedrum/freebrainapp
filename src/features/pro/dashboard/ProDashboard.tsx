import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Users, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";

/**
 * Pro dashboard — the landing screen after org creation (`/pro/account`).
 *
 * Phase 2.1 ships the shell: which org am I, and what role do I hold.
 * Step 2.4 adds the residents list + statuses and the org points summary,
 * reusing `daily_checkins` / `managed_checkins` — no data logic here yet.
 *
 * Gated by ProtectedRoute today; ProGuard (role + subscription) switches on
 * in 2.4 once role propagation is verified end-to-end in the 2.7 walkthrough.
 */
export function ProDashboard() {
  const { t } = useTranslation();
  const { org, isLoading } = useCurrentOrg();

  if (isLoading && !org) {
    return <BrainFactLoader isLoading={isLoading} />;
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
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      <div className="flex items-center gap-3">
        <div>
          <h1 className="text-3xl font-heading font-bold">{org.name}</h1>
          <Badge variant="secondary" className="mt-1">
            {t(`roles.${org.role}`, org.role)}
          </Badge>
        </div>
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
    </div>
  );
}
