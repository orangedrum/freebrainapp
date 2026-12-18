import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { getRoleLocaleKey } from "@/lib/userDirectory";
import type { AdminStats } from "@/features/admin/useAdminStats";
import { AddFacilityDialog } from "@/features/admin/AddFacilityDialog";
import { FacilityAccessUrl } from "@/features/admin/FacilityAccessUrl";
import { facilityAccessUrl } from "@/features/admin/provisionFacility";

interface Props {
  stats: AdminStats;
  /** Refetch stats after a facility was provisioned (new org appears). */
  onFacilityProvisioned: () => void;
}

/** Recent users (with roles) and the organization list. */
export function AdminUsersSection({ stats, onFacilityProvisioned }: Props) {
  const { t } = useTranslation();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("adminDash.recentUsers", "Recent users")}</CardTitle>
        </CardHeader>
        <CardContent>
          {stats.recentUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("adminDash.noUsers", "No users found.")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-left">
                    <th className="py-2 pr-4 font-medium">{t("adminDash.colEmail", "Email")}</th>
                    <th className="py-2 pr-4 font-medium">{t("adminDash.colRole", "Role")}</th>
                    <th className="py-2 font-medium">{t("adminDash.colCreated", "Joined")}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentUsers.map((user) => (
                    <tr key={user.id} className="border-b border-border/30">
                      <td className="py-2 pr-4 truncate max-w-[220px]">{user.email}</td>
                      <td className="py-2 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {user.roles.length === 0 ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            user.roles.map((role) => (
                              <Badge key={role} variant="secondary" className="text-[10px]">
                                {t(`roles.${getRoleLocaleKey(role)}`, role)}
                              </Badge>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="py-2 text-muted-foreground">
                        {format(new Date(user.created_at), "yyyy-MM-dd")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle>{t("adminDash.orgsTitle", "Organizations")}</CardTitle>
          <Button
            size="sm"
            onClick={() => setIsAddDialogOpen(true)}
            aria-label={t("adminFacility.open", "Add facility with director")}
            title={t("adminFacility.open", "Add facility with director")}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </CardHeader>
        <CardContent>
          {stats.orgs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("adminDash.noOrgs", "No organizations yet.")}
            </p>
          ) : (
            <ul className="space-y-2">
              {stats.orgs.map((org) => (
                <li key={org.id} className="flex flex-col gap-2 rounded-lg border border-border/50 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{org.name}</span>
                    <Badge
                      variant={org.subscription_status === "active" ? "default" : "secondary"}
                      className="text-[10px]"
                    >
                      {org.subscription_status}
                    </Badge>
                  </div>
                  {/* The director's access URL — hand this to the facility. */}
                  <FacilityAccessUrl url={facilityAccessUrl()} compact />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AddFacilityDialog
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        onProvisioned={onFacilityProvisioned}
      />
    </div>
  );
}
