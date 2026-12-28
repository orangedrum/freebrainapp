import { useTranslation } from "react-i18next";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Activity, Info } from "lucide-react";
import { useWeeklyOrgMovement } from "@/features/pro/checkin/useWeeklyOrgMovement";

/**
 * OrgWeeklyMovementCard — the merged "Symptom Correlation" view for
 * directors/faculty on the legacy /pro page: one mark per week, average
 * movement minutes (bars) against average general wellness (line),
 * combined across every resident in scope. Per-individual movement
 * insights stay in the roster drawer (ProFreeBrainerDetailDrawer).
 *
 * Averages only — no individual symptom entry is ever rendered here.
 */
export function OrgWeeklyMovementCard() {
  const { t } = useTranslation();
  const { points, residentCount, isLoading } = useWeeklyOrgMovement();

  if (!isLoading && residentCount === 0) return null;

  return (
    <Card className="border-2 border-primary/20 bg-card shadow-md">
      <CardHeader className="pb-3">
        <CardTitle className="text-xl font-bold font-heading flex items-center gap-2 text-foreground">
          <Activity className="h-5 w-5 text-primary" />
          {t("pro.weeklyMovement.title", "Symptom Correlation")}
        </CardTitle>
        <CardDescription className="text-xs text-muted-foreground">
          {t(
            "pro.weeklyMovement.description",
            "Weekly average movement and general wellness across all residents."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="h-64 flex items-center justify-center text-xs text-muted-foreground">
            {t("pro.weeklyMovement.loading", "Loading weekly movement data...")}
          </div>
        ) : points.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-xs text-muted-foreground">
            {t("pro.weeklyMovement.empty", "No check-ins recorded yet.")}
          </div>
        ) : (
          <div className="h-64 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={points} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="weekLabel" tick={{ fontSize: 10, fill: "currentColor", opacity: 0.6 }} />
                <YAxis
                  yAxisId="left"
                  orientation="left"
                  tick={{ fontSize: 10, fill: "currentColor", opacity: 0.6 }}
                  domain={[0, 60]}
                  unit="m"
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fontSize: 10, fill: "currentColor", opacity: 0.6 }}
                  domain={[0, 10]}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      const point = payload[0]?.payload;
                      return (
                        <div className="bg-popover text-popover-foreground border p-2.5 rounded-lg shadow-xl text-xs space-y-1">
                          <p className="font-bold border-b pb-1 text-foreground">{label}</p>
                          <p className="text-primary font-semibold">
                            {t("pro.weeklyMovement.tooltipMovement", "Avg movement:")} {point?.avgMovementMinutes ?? 0} mins
                          </p>
                          <p className="text-gold font-semibold">
                            {t("pro.weeklyMovement.tooltipWellness", "Avg wellness score:")}{" "}
                            {point?.symptomSeverity ?? "—"}/10
                          </p>
                          <p className="text-muted-foreground">
                            {t("pro.weeklyMovement.tooltipCheckins", "{{count}} check-ins this week", {
                              count: point?.checkinsPerWeek ?? 0,
                            })}
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: "11px", paddingTop: "10px" }}
                  formatter={(value) => (
                    <span className="text-foreground/80 font-medium">
                      {value === "avgMovementMinutes"
                        ? t("pro.weeklyMovement.legendMovement", "Avg Movement (mins/week)")
                        : t("pro.weeklyMovement.legendWellness", "Avg Wellness (1-10)")}
                    </span>
                  )}
                />
                <Bar
                  yAxisId="left"
                  dataKey="avgMovementMinutes"
                  name="avgMovementMinutes"
                  fill="hsl(var(--primary-raw))"
                  radius={[4, 4, 0, 0]}
                  opacity={0.8}
                  barSize={28}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="symptomSeverity"
                  name="symptomSeverity"
                  stroke="hsl(var(--gold))"
                  strokeWidth={3}
                  dot={{ r: 3, fill: "hsl(var(--gold))" }}
                  activeDot={{ r: 6 }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-muted/30 p-2.5 rounded-lg border border-border/60">
          <Info className="h-4 w-4 text-primary shrink-0" />
          <span>
            {t(
              "pro.weeklyMovement.note",
              "Each mark is one week: average movement minutes and average general wellness across all residents. Click a resident in the roster for their individual insights."
            )}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
