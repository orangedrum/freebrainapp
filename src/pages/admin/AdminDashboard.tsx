import { useTranslation } from "react-i18next";
import { Shield, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";
import { useAuth } from "@/contexts/AuthContext";
import { useAdminStats } from "@/features/admin/useAdminStats";
import { AdminStatsSection } from "@/features/admin/AdminStatsSection";
import { AdminBillingSection } from "@/features/admin/AdminBillingSection";
import { AdminUsersSection } from "@/features/admin/AdminUsersSection";
import { PlaylistManager } from "@/components/profile/PlaylistManager";

/**
 * Admin — the production-management view of the admin login: stats, users,
 * organizations, and the global playlist/video content every FreeBrainer sees.
 *
 * Sibling of RoleTesting (/role-testing), which holds QA tools instead
 * (test accounts, check-in reset, fake sessions, cache wipe). Both are gated
 * by the same email-based isAdmin. Data comes from the admin-stats Edge
 * Function (auth: the live admin JWT — no secret required).
 * Role documentation lives in docs/ROLES.md only — never rendered here.
 */
export default function AdminDashboard() {
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const { stats, error, isLoading, refetch } = useAdminStats();

  if (!isAdmin) {
    return (
      <div className="flex justify-center p-8">
        {t("adminDash.notAuthorized", "Admin access required.")}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Shield className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-heading font-bold">
              {t("adminDash.title", "Admin")}
            </h1>
            <p className="text-muted-foreground">
              {t("adminDash.subtitle", "Stats, users, organizations, and content.")}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={refetch} disabled={isLoading} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          {t("adminDash.refresh", "Refresh")}
        </Button>
      </div>

      {isLoading && !stats && <BrainFactLoader isLoading={isLoading} />}

      {error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {t("adminDash.errorPrefix", "Failed to load stats:")} {error}
        </div>
      )}

      {stats && (
        <>
          <AdminStatsSection stats={stats} />
          <AdminBillingSection stats={stats} />
          <AdminUsersSection stats={stats} onFacilityProvisioned={refetch} />
        </>
      )}

      {/* Global content management — independent of the stats request */}
      <PlaylistManager isAdmin={true} />
    </div>
  );
}
