import { useState } from "react";
import { useTranslation } from "react-i18next";
import { UserPlus, Loader2, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ManagedFreeBrainerForm } from "@/features/pro/residents/ManagedFreeBrainerForm";
import type { OrgResident, ResidentInput } from "@/features/pro/residents/useOrgResidents";

interface Props {
  residents: OrgResident[];
  isLoading: boolean;
  checkedInTodayIds: ReadonlySet<string>;
  onAdd: (input: ResidentInput) => Promise<boolean>;
}

/**
 * ResidentsSection — the org roster with today's check-in status
 * (PRO_B2B_PLAN step 2.4 list half; the form is step 2.3).
 *
 * Data lives in `useOrgResidents` (owned by `ProDashboard` so the dashboard
 * composes one query per concern); this section only renders it and toggles
 * the add form. Status badges come from `useOrgCheckins` — a resident is
 * "Checked in today" when a `managed_checkins` row exists for the local date.
 */
export function ResidentsSection({ residents, isLoading, checkedInTodayIds, onAdd }: Props) {
  const { t } = useTranslation();
  const [showForm, setShowForm] = useState(false);

  const handleAdd = async (input: ResidentInput) => {
    const ok = await onAdd(input);
    if (ok) setShowForm(false);
    return ok;
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          {t("proDash.residentsTitle", "Residents")}
        </CardTitle>
        {!showForm && (
          <Button size="sm" variant="outline" className="gap-2" onClick={() => setShowForm(true)}>
            <UserPlus className="h-4 w-4" />
            {t("proResident.addBtn", "Add resident")}
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {showForm && <ManagedFreeBrainerForm onAdd={handleAdd} onCancel={() => setShowForm(false)} />}

        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("proResident.loading", "Loading residents…")}
          </p>
        ) : residents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("proDash.residentsEmpty", "No residents yet.")}
          </p>
        ) : (
          <ul className="divide-y divide-border/40">
            {residents.map((resident) => {
              const checkedToday = checkedInTodayIds.has(resident.id);
              const details = [resident.conditions, resident.location]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={resident.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{resident.display_name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {details || new Date(resident.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      checkedToday
                        ? "border-success/40 bg-success/10 text-success"
                        : "text-muted-foreground"
                    }
                  >
                    {checkedToday
                      ? t("proResident.checkedToday", "Checked in today")
                      : t("proResident.notCheckedToday", "Not checked in yet")}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
