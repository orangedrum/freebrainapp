import { useTranslation } from "react-i18next";
import { Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ResidentLeaderboardEntry } from "@/features/pro/checkin/residentLeaderboard";

interface Props {
  entries: ResidentLeaderboardEntry[];
}

/**
 * ResidentLeaderboardCard — org residents ranked by check-in days
 * (companion to StaffLeaderboardCard, which ranks the people who recorded
 * check-ins). Shows every roster resident, so a resident with no check-ins
 * still appears with 0 days.
 */
export function ResidentLeaderboardCard({ entries }: Props) {
  const { t } = useTranslation();

  if (entries.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Trophy className="h-4 w-4 text-gold" />
          {t("residentLeaderboard.title", "Residents")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {entries.map((entry, index) => (
            <li
              key={entry.residentId}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="w-5 text-muted-foreground">{index + 1}</span>
                <span className="truncate text-foreground">{entry.name}</span>
              </span>
              <span className="shrink-0 text-muted-foreground">
                {t("residentLeaderboard.days", "{{count}} check-in days", {
                  count: entry.days,
                })}
                {" · "}
                {t("residentLeaderboard.points", "{{count}} points", {
                  count: entry.points,
                })}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
