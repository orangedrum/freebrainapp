import { useTranslation } from "react-i18next";
import { Award } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  totalPoints: number;
  checkinCount: number;
  /** Points the signed-in member earned by recording check-ins (step 2.8). */
  myPoints?: number;
}

/**
 * PointsSummaryCard — org points summary (PRO_B2B_PLAN step 2.4).
 *
 * `totalPoints` is SUM(managed_checkins.points_earned) for the org, computed
 * in `useOrgCheckins` from one read — the same rows the resident status badges
 * derive from, so the number on the card always matches the list below it.
 * Verify against SQL: `select sum(points_earned) from managed_checkins where org_id='…'`.
 * `myPoints` (2.8) is that same sum filtered to `checked_by = you`.
 */
export function PointsSummaryCard({ totalPoints, checkinCount, myPoints }: Props) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Award className="h-4 w-4 text-gold" />
          {t("proDash.pointsTitle", "Points")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-3xl font-heading font-bold">
          {t("proDash.pointsTotal", "{{count}} points earned", { count: totalPoints })}
        </p>
        <p className="text-sm text-muted-foreground">
          {t("proDash.pointsCheckins", "{{count}} check-ins recorded", { count: checkinCount })}
        </p>
        {myPoints !== undefined && (
          <p className="text-sm text-muted-foreground">
            {t("proDash.pointsMine", "{{count}} points from your check-ins", {
              count: myPoints,
            })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
