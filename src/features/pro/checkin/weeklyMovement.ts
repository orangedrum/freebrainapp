/**
 * buildWeeklyMovement — merged, per-week movement + general-wellness
 * aggregates across several residents (the org "Symptom Correlation"
 * card on the legacy /pro page).
 *
 * Owner rule (2026-12-26): each mark is one WEEK. Movement consistency is
 * weekly — how many daily check-ins happened that week and the average
 * movement minutes those check-ins recorded — plotted against the week's
 * average general wellness (mean symptom severity). Both values are
 * averages across every resident with data that week, so the merged
 * series never shows one person's raw Tier-1 symptom entry.
 *
 * Pure, so the merge rules are unit-testable without a client.
 */

/** One `daily_checkins` row, flattened for reads. */
export interface DailyMovementRow {
  user_id: string;
  checkin_date: string;
  duration_minutes?: number | null;
  moved?: boolean | null;
  symptom_levels?: unknown;
}

/** One week's merged mark. */
export interface WeeklyMovementPoint {
  /** Monday of the week, YYYY-MM-DD. */
  weekStart: string;
  weekLabel: string;
  /** Mean movement minutes across that week's check-ins. */
  avgMovementMinutes: number;
  /** Check-in rows that week, across all residents. */
  checkinsPerWeek: number;
  /** Distinct resident-days ÷ (residents active that week × 7), as %. */
  movementConsistencyPercent: number;
  /** Mean symptom severity that week, or null when no row carried one. */
  symptomSeverity: number | null;
}

function parseLocalDate(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatLocalDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Monday (local) of the week containing `dateStr`. */
export function weekStartOf(dateStr: string): string | null {
  const date = parseLocalDate(dateStr);
  if (!date) return null;
  const day = date.getDay(); // 0 = Sunday
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + offsetToMonday);
  return formatLocalDate(date);
}

/** Mean of a `symptom_levels` object's numeric values, or null. */
function rowSymptomSeverity(row: DailyMovementRow): number | null {
  const levels = row.symptom_levels;
  if (!levels || typeof levels !== "object" || Array.isArray(levels)) return null;
  const values = Object.values(levels as Record<string, unknown>).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * The last `weeks` calendar weeks (Mon–Sun, current week included and
 * partial), oldest first. Weeks with no check-ins still get a mark
 * (0 minutes, no severity) so the axis never lies about a gap.
 */
export function buildWeeklyMovement(
  rows: readonly DailyMovementRow[],
  options: { weeks?: number; today?: Date } = {}
): WeeklyMovementPoint[] {
  const weeks = options.weeks ?? 4;
  const today = options.today ?? new Date();
  const currentWeekStart = weekStartOf(formatLocalDate(today));
  if (!currentWeekStart) return [];

  const weekStarts: string[] = [];
  const cursor = parseLocalDate(currentWeekStart)!;
  cursor.setDate(cursor.getDate() - (weeks - 1) * 7);
  for (let i = 0; i < weeks; i++) {
    weekStarts.push(formatLocalDate(cursor));
    cursor.setDate(cursor.getDate() + 7);
  }
  const weekSet = new Set(weekStarts);

  interface Accumulator {
    minutesTotal: number;
    checkins: number;
    severityTotal: number;
    severityCount: number;
    residentDays: Set<string>;
    residents: Set<string>;
  }
  const byWeek = new Map<string, Accumulator>(
    weekStarts.map((ws) => [
      ws,
      { minutesTotal: 0, checkins: 0, severityTotal: 0, severityCount: 0, residentDays: new Set(), residents: new Set() },
    ])
  );

  for (const row of rows) {
    const ws = weekStartOf(row.checkin_date);
    if (!ws || !weekSet.has(ws)) continue;
    const acc = byWeek.get(ws)!;
    acc.checkins += 1;
    acc.minutesTotal += row.duration_minutes ?? (row.moved ? 20 : 0);
    acc.residentDays.add(`${row.user_id}:${row.checkin_date}`);
    acc.residents.add(row.user_id);
    const severity = rowSymptomSeverity(row);
    if (severity !== null) {
      acc.severityTotal += severity;
      acc.severityCount += 1;
    }
  }

  return weekStarts.map((ws) => {
    const acc = byWeek.get(ws)!;
    const labelDate = parseLocalDate(ws)!;
    return {
      weekStart: ws,
      weekLabel: labelDate.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      avgMovementMinutes: acc.checkins > 0 ? Math.round(acc.minutesTotal / acc.checkins) : 0,
      checkinsPerWeek: acc.checkins,
      movementConsistencyPercent:
        acc.residents.size > 0
          ? Math.round((acc.residentDays.size / (acc.residents.size * 7)) * 100)
          : 0,
      symptomSeverity:
        acc.severityCount > 0
          ? Math.round((acc.severityTotal / acc.severityCount) * 10) / 10
          : null,
    };
  });
}
