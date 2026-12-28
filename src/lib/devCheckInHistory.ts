/**
 * devCheckInHistory — preview check-in history for dev-bypass mode.
 *
 * The mock `daily_checkins` table used to hold nothing but the row written by
 * the current session, so every streak card in Preview Role read `streak = 0`
 * and the moved/rest/flare tallies read `0/0/0` — impossible to validate
 * PRO_B2B_PLAN step 3.3 against.
 *
 * This seeds 30 days of plausible PAST days (never today — today's state is
 * owned by `getDevCheckInToday()` / the row the check-in flow writes) for
 * dev-prefixed ids only. Idempotent: rows already present are never touched,
 * so a preview check-in the admin recorded stays exactly where it is.
 */
import { readTable, writeTable } from "@/lib/mockTables";

/** One `daily_checkins` row as the preview seed writes it. */
interface PreviewCheckInRow {
  id: string;
  user_id: string;
  checkin_date: string;
  created_at: string;
  moved: boolean;
  checkin_status: string;
  duration_minutes: number;
  movement_type: string;
  notes: string;
  points_earned: number;
  aha_insight: null;
}

const HISTORY_DAYS = 30;
const MS_PER_DAY = 1000 * 3600 * 24;

/** Only fake accounts get fake history — a real UUID is never seeded. */
function isPreviewAccount(userId: string): boolean {
  return userId.startsWith("dev-");
}

function toDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A readable, deterministic mix so the ratio card has something to show. */
function statusForDaysAgo(daysAgo: number): string {
  if (daysAgo % 9 === 0) return "flare_up";
  if (daysAgo % 4 === 0) return "rest_day";
  return "moved";
}

/** Fill in the 30 past days a preview account is missing. No-ops otherwise. */
function seedHistory(userId: string): void {
  if (!isPreviewAccount(userId)) return;

  const rows: PreviewCheckInRow[] = readTable("daily_checkins");
  const existing = new Set(
    rows.filter((row) => row.user_id === userId).map((row) => row.checkin_date)
  );

  const fresh: PreviewCheckInRow[] = [];
  for (let daysAgo = 1; daysAgo <= HISTORY_DAYS; daysAgo++) {
    const date = new Date(Date.now() - daysAgo * MS_PER_DAY);
    const checkinDate = toDateString(date);
    if (existing.has(checkinDate)) continue;

    const status = statusForDaysAgo(daysAgo);
    fresh.push({
      id: `ck-hist-${userId}-${checkinDate}`,
      user_id: userId,
      checkin_date: checkinDate,
      created_at: date.toISOString(),
      moved: status === "moved",
      checkin_status: status,
      duration_minutes: status === "moved" ? 20 : 0,
      movement_type: status === "moved" ? "Guided Video" : status === "rest_day" ? "Rest Day" : "Flare-Up",
      notes: "",
      points_earned: status === "moved" ? 50 : 10,
      aha_insight: null,
    });
  }

  if (fresh.length > 0) writeTable("daily_checkins", [...rows, ...fresh]);
}

/**
 * All check-ins for a preview account, newest first — seeding the missing
 * past days first so a fresh browser gets a full streak on first paint.
 */
export function getDevCheckInHistory(userId: string): PreviewCheckInRow[] {
  if (!isPreviewAccount(userId)) return [];
  seedHistory(userId);
  const rows: PreviewCheckInRow[] = readTable("daily_checkins");
  return rows
    .filter((row) => row.user_id === userId)
    .sort((a, b) => (a.checkin_date < b.checkin_date ? 1 : -1));
}
