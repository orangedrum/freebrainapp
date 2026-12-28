/**
 * devBypassProHistory — resident check-in HISTORY for the Pro preview:
 * the 28-day `daily_checkins` seed plus the two-table reconciliation
 * that keeps `managed_checkins` and `daily_checkins` in agreement.
 * Split out of devBypassProSeed (300-line rule); preview-only.
 */
import { readTable, writeTable } from "@/lib/mockTables";

/** Local calendar date — `checkin_date` is a DATE and "today" is the viewer's today. */
export function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * 28 days of `daily_checkins` for the two residents, so every resident
 * surface that reads Tier-2 check-ins (roster today/streak, the weekly
 * Movement Insights aggregate, the per-resident drawer chart/history)
 * shows the SAME seeded activity as `managed_checkins` — alpha moved
 * today, alpha rested and beta moved yesterday. Deterministic (no
 * Math.random), so the preview is stable across reloads.
 */
export function buildResidentDailyCheckins(
  alphaId: string,
  betaId: string
): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  const residents = [
    { id: alphaId, slug: "alpha" },
    { id: betaId, slug: "beta" },
  ];
  for (const resident of residents) {
    for (let daysAgo = 27; daysAgo >= 0; daysAgo--) {
      const isAlpha = resident.slug === "alpha";
      // Beta has no check-in today — matches the managed_checkins set.
      if (!isAlpha && daysAgo === 0) continue;
      const status = isAlpha
        ? daysAgo === 1 || daysAgo % 7 === 6 ? "rest_day" : daysAgo % 9 === 8 ? "flare_up" : "moved"
        : daysAgo % 7 === 2 || daysAgo % 7 === 5 ? "rest_day" : daysAgo % 12 === 10 ? "flare_up" : "moved";
      const date = localDate(-daysAgo);
      const [y, m, d] = date.split("-").map(Number);
      const severityBase = status === "moved" ? 4 : 6;
      rows.push({
        id: `dev-dci-${resident.slug}-${date}`,
        user_id: resident.id,
        checkin_date: date,
        created_at: new Date(y, m - 1, d, 12).toISOString(),
        moved: status === "moved",
        checkin_status: status,
        duration_minutes: status === "moved" ? 20 + (daysAgo * 3) % 15 : 0,
        movement_type: status === "moved" ? "Guided Video" : status === "rest_day" ? "Rest Day" : "Flare-Up",
        notes: "",
        points_earned: status === "moved" ? 50 : 10,
        symptom_levels: {
          energy: Math.min(9, severityBase + (daysAgo % 3)),
          pain: Math.min(9, severityBase + ((daysAgo + 1) % 3)),
          mood: Math.max(2, severityBase - 1 + (daysAgo % 2)),
        },
      });
    }
  }
  return rows;
}

/**
 * Reconcile the two check-in tables in the mock store, both ways.
 *
 * One resident check-in is ONE event recorded in two tables:
 * `managed_checkins` (Pro dashboard badges/points) and `daily_checkins`
 * (roster today/streak, status card, drawer, weekly chart). The live
 * write paths now mirror at record time, but rows recorded before that
 * bridge existed (or through the Faculty Tools check-in modal, which
 * writes `daily_checkins` only) exist on one side only — the exact
 * "checked in on one screen, not the other" inconsistency. Append-only
 * heal: for every row missing its counterpart, append the mirror.
 * Seeded history (`dev-dci-*` daily rows) is excluded from the
 * daily→managed direction so the staff/resident leaderboards keep
 * their validated seed totals. Preview-only — runs inside
 * `seedDevProTables`, which never runs outside dev-bypass.
 */
export function reconcileCheckInTables(staffUserId: string): void {
  const managed = readTable("managed_checkins") as Array<Record<string, unknown>>;
  const daily = readTable("daily_checkins") as Array<Record<string, unknown>>;
  if (managed.length === 0 && daily.length === 0) return;

  const dailyKeys = new Set(daily.map((r) => `${r.user_id}|${r.checkin_date}`));
  const managedKeys = new Set(
    managed.map((r) => `${r.managed_freebrainer_id}|${r.checkin_date}`)
  );
  const orgByResident = new Map<string, unknown>(
    (readTable("managed_freebrainers") as Array<Record<string, unknown>>).map((r) => [
      String(r.id),
      r.org_id,
    ])
  );

  const missingDaily = managed
    .filter((r) => !dailyKeys.has(`${r.managed_freebrainer_id}|${r.checkin_date}`))
    .map((r) => ({
      id: `dev-mirror-daily-${r.id}`,
      user_id: r.managed_freebrainer_id,
      checkin_date: r.checkin_date,
      created_at: r.created_at,
      moved: r.checkin_status === "moved",
      checkin_status: r.checkin_status,
      duration_minutes: r.checkin_status === "moved" ? 20 : 0,
      movement_type:
        r.checkin_status === "moved" ? "Guided Video" : r.checkin_status === "rest_day" ? "Rest Day" : "Flare-Up",
      notes: "",
      points_earned: r.points_earned ?? 10,
    }));
  if (missingDaily.length > 0) writeTable("daily_checkins", [...daily, ...missingDaily]);

  const missingManaged = daily
    .filter(
      (r) =>
        !String(r.id).startsWith("dev-dci-") &&
        orgByResident.has(String(r.user_id)) &&
        orgByResident.get(String(r.user_id)) &&
        !managedKeys.has(`${r.user_id}|${r.checkin_date}`)
    )
    .map((r) => ({
      id: `dev-mirror-managed-${r.id}`,
      org_id: orgByResident.get(String(r.user_id)),
      managed_freebrainer_id: r.user_id,
      // Daily rows carry no recorder; Sam is the preview faculty seat.
      checked_by: staffUserId,
      checkin_date: r.checkin_date,
      checkin_status: r.checkin_status ?? (r.moved ? "moved" : "rest_day"),
      points_earned: 10,
      created_at: r.created_at,
    }));
  if (missingManaged.length > 0) writeTable("managed_checkins", [...managed, ...missingManaged]);
}

