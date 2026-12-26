import { useTranslation } from "react-i18next";
import { Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import type { StaffLeaderboardEntry } from "@/features/pro/checkin/staffLeaderboard";

interface Props {
  entries: StaffLeaderboardEntry[];
}

/**
 * StaffLeaderboardCard — director/faculty ranking by points recorded
 * (PRO_B2B_PLAN step 2.8). Renders nothing until someone has recorded a
 * check-in, so a fresh org's dashboard is unchanged. The signed-in member
 * is highlighted; names fall back to a localized label when a profile row
 * is missing.
 */
export function StaffLeaderboardCard({ entries }: Props) {
  const { t } = useTranslation();
  const { user } = useAuth();

  if (entries.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Trophy className="h-4 w-4 text-gold" />
          {t("staffLeaderboard.title", "Points leaderboard")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {entries.map((entry, index) => {
            const isMe = entry.userId === user?.id;
            return (
              <li
                key={entry.userId}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-5 text-muted-foreground">{index + 1}</span>
                  <span
                    className={`truncate ${isMe ? "font-semibold text-foreground" : "text-foreground"}`}
                  >
                    {entry.name || t("staffLeaderboard.unnamed", "Staff member")}
                  </span>
                  {isMe && (
                    <Badge variant="secondary" className="text-[10px]">
                      {t("staffLeaderboard.you", "You")}
                    </Badge>
                  )}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {t("staffLeaderboard.points", "{{count}} points", {
                    count: entry.points,
                  })}
                </span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
