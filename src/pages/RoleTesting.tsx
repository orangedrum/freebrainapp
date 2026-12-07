import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FlaskConical, RotateCcw, Activity, Trash2 } from "lucide-react";
import { SessionTestPanel } from "@/features/profile/SessionTestPanel";
import { useAuth } from "@/contexts/AuthContext";
import { TestAccountsPanel } from "@/features/admin/TestAccountsPanel";
import {
  useRoleTestingTools,
  clearAllCachesAndReload,
} from "@/features/admin/useRoleTestingTools";

/**
 * Role Testing — the QA view of the admin login.
 *
 * Answers "can I exercise every role and flow?": test-account org chart,
 * check-in reset, fake Calendly sessions, cache wipe. Deliberately separate
 * from Admin (/admin), which is production management: stats, users,
 * organizations, and content. Both are gated by the same isAdmin.
 *
 * Pure composition — all behaviour lives in useRoleTestingTools.
 */
export default function RoleTesting() {
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const { isResetting, resetCheckIn } = useRoleTestingTools();

  if (!isAdmin) {
    return (
      <div className="flex justify-center p-8">
        {t("roleTesting.notAuthorized", "Admin access required.")}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      <div className="flex items-center gap-3">
        <FlaskConical className="h-8 w-8 text-primary" />
        <div>
          <h1 className="text-3xl font-heading font-bold">
            {t("roleTesting.title", "Role Testing")}
          </h1>
          <p className="text-muted-foreground">
            {t("roleTesting.subtitle", "Test accounts, role switching, and debug tools.")}
          </p>
        </div>
      </div>

      {/* Test Accounts */}
      <TestAccountsPanel />

      {/* Reset Check-in */}
      <Card className="border-primary/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-primary">
            <Activity className="h-5 w-5" />
            {t("roleTesting.resetCheckinTitle", "Reset Check-in")}
          </CardTitle>
          <CardDescription>
            {t("roleTesting.resetCheckinDesc", "Clear today's check-in so you can run the full daily flow again.")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="outline"
            size="sm"
            onClick={resetCheckIn}
            disabled={isResetting}
            className="gap-2"
          >
            <RotateCcw className="h-4 w-4" />
            {t("checkin.resetAdmin", "Reset Check-in (Admin)")}
          </Button>
        </CardContent>
      </Card>

      {/* Session Test Panel */}
      <SessionTestPanel />

      {/* Clear All Caches & Reload */}
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            {t("roleTesting.clearCacheTitle", "Clear All Caches & Reload")}
          </CardTitle>
          <CardDescription>
            {t("roleTesting.clearCacheDesc", "Wipes localStorage, service workers, and browser cache. The app will hard-reload immediately. Use this to force all users onto the latest version.")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => clearAllCachesAndReload()}
            className="gap-2"
          >
            <Trash2 className="h-4 w-4" />
            {t("roleTesting.clearCacheButton", "Clear & Reload")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
