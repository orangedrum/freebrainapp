import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { getRoleLocaleKey } from "@/lib/userDirectory";
import type { AdminStats } from "@/features/admin/useAdminStats";
import { AddFacilityDialog } from "@/features/admin/AddFacilityDialog";
import { AdminUserActions } from "@/features/admin/AdminUserActions";
import { AdminOrgActions } from "@/features/admin/AdminOrgActions";

interface Props {
  stats: AdminStats;
  /** Refetch stats after a facility was provisioned (new org appears). */
  onFacilityProvisioned: () => void;
}

/**
 * AdminUsersSection — the platform admin's user management + organizations.
 *
 * Users card: searchable list of EVERY account (admin-stats v2 returns all,
 * paginated) with per-row resend / change-email / delete (AdminUserActions,
 * backed by the manage-users Edge Function). Search is client-side over the
 * full list — the product-shift filter pattern, no extra round trip.
 * Organizations card: provision button (+), each facility's path hint in
 * the header, and per-row rename / delete (AdminOrgActions).
 */
export function AdminUsersSection({ stats, onFacilityProvisioned }: Props) {
  const { t } = useTranslation();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();
  const visibleUsers = query
    ? stats.users.filter((user) => user.email.toLowerCase().includes(query))
    : stats.users;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("adminDash.usersTitle", "Users")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("adminDash.searchUsers", "Search by email…")}
              aria-label={t("adminDash.searchUsers", "Search by email…")}
              className="pl-8"
            />
          </div>

          {stats.users.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("adminDash.noUsers", "No users found.")}</p>
          ) : visibleUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("adminDash.noSearchResults", "No users match your search.")}
            </p>
          ) : (
            <div className="max-h-[420px] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-left">
                    <th className="py-2 pr-3 font-medium">{t("adminDash.colEmail", "Email")}</th>
                    <th className="py-2 pr-3 font-medium">{t("adminDash.colRole", "Role")}</th>
                    <th className="py-2 pr-3 font-medium">{t("adminDash.colCreated", "Joined")}</th>
                    <th className="py-2 font-medium">
                      <span className="sr-only">{t("adminDash.colActions", "Actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleUsers.map((user) => (
                    <tr key={user.id} className="border-b border-border/30">
                      <td className="py-2 pr-3 truncate max-w-[200px]">{user.email}</td>
                      <td className="py-2 pr-3">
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
                      <td className="py-2 pr-3 text-muted-foreground">
                        {format(new Date(user.created_at), "yyyy-MM-dd")}
                      </td>
                      <td className="py-2">
                        <AdminUserActions userId={user.id} email={user.email} onChanged={onFacilityProvisioned} />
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
          <CardTitle className="flex items-center gap-2">
            {t("adminDash.orgsTitle", "Organizations")}
            {/* The facility path — admins know what it means; no per-row links. */}
            <span className="text-xs font-normal text-muted-foreground">/pro/account</span>
          </CardTitle>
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
                <li key={org.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/50 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-medium">{org.name}</span>
                    <Badge
                      variant={org.subscription_status === "active" ? "default" : "secondary"}
                      className="shrink-0 text-[10px]"
                    >
                      {org.subscription_status}
                    </Badge>
                  </div>
                  <AdminOrgActions orgId={org.id} name={org.name} onChanged={onFacilityProvisioned} />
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
