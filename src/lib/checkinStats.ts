/**
 * checkinStats — the single definition of what a list of check-ins means.
 *
 * Streak, the moved/rest/flare tallies and the journal notes used to be
 * computed inline in `useCheckInData`'s production branch while the dev-bypass
 * branch hard-coded `streak = 1` — so preview could never demonstrate a streak
 * card (PRO_B2B_PLAN step 3.3). Both branches now call this one function.
 *
 * Pure: no React, no Supabase, no localStorage.
 */

export interface CheckInRow {
  checkin_date: string;
  checkin_status?: string | null;
  moved?: boolean | null;
  notes?: string | null;
}

export interface CheckInSummary {
  /** Consecutive days ending today (or yesterday when today is missing). */
  streak: number;
  stats: { moved: number; rest: number; flare: number };
  /** Newest first, only rows that carry a note. */
  journals: { date: string; note: string }[];
}

const MS_PER_DAY = 1000 * 3600 * 24;

/**
 * Calendar-day number for a local date, from its Y/M/D parts only.
 * `checkin_date` is a DATE (no time, no zone): parsing it with
 * `new Date("2026-12-26")` yields UTC midnight, which against a local
 * "now" drifts by the TZ offset — in US evenings every streak read 0.
 * Day-number subtraction on the parts is exact in every timezone.
 */
function dayNumber(year: number, monthIndex: number, day: number): number {
  return Math.floor(Date.UTC(year, monthIndex, day) / MS_PER_DAY);
}

function dayNumberOfDateString(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!match) return null;
  return dayNumber(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/**
 * Summarize check-ins ordered newest-first (any order is tolerated — the
 * streak walk itself sorts).
 *
 * Streak semantics, unchanged from the original inline code: start at today,
 * accept a row when it is at most one day from the current cursor, then move
 * the cursor to that row. A gap longer than a day stops the walk.
 */
export function summarizeCheckIns(allCheckins: CheckInRow[]): CheckInSummary {
  const rows = [...allCheckins].sort((a, b) =>
    a.checkin_date < b.checkin_date ? 1 : a.checkin_date > b.checkin_date ? -1 : 0
  );

  let streak = 0;
  const now = new Date();
  let cursorDay = dayNumber(now.getFullYear(), now.getMonth(), now.getDate());
  for (const checkin of rows) {
    const rowDay = dayNumberOfDateString(checkin.checkin_date);
    if (rowDay === null || cursorDay - rowDay > 1) break;
    streak++;
    cursorDay = rowDay;
  }

  const stats = { moved: 0, rest: 0, flare: 0 };
  const journals: { date: string; note: string }[] = [];
  for (const row of rows) {
    if (row.checkin_status === "moved" || row.moved) stats.moved++;
    else if (row.checkin_status === "rest_day") stats.rest++;
    else if (row.checkin_status === "flare_up") stats.flare++;
    if (row.notes) journals.push({ date: row.checkin_date, note: row.notes });
  }

  return { streak, stats, journals };
}
