import type { OrgCheckin } from "./useOrgCheckins";

/** One staff member's totals on the Pro dashboard points leaderboard. */
export interface StaffLeaderboardEntry {
  userId: string;
  /** Display name from `profiles`; undefined when no profile row exists — the card localizes the fallback. */
  name?: string;
  points: number;
}

/**
 * buildStaffLeaderboard (PRO_B2B_PLAN 2.8) — groups org check-ins by the
 * member who recorded them and sums `points_earned`, highest first.
 *
 * Pure so the ordering/summing rules are unit-testable without a client:
 * rows with no `checked_by` (legacy/anonymous) are skipped, ties keep
 * insertion order (stable sort), and a missing profile name is left
 * undefined rather than guessed — the caller localizes it.
 */
export function buildStaffLeaderboard(
  checkins: readonly OrgCheckin[],
  names: ReadonlyMap<string, string>
): StaffLeaderboardEntry[] {
  const totals = new Map<string, number>();
  for (const checkin of checkins) {
    if (!checkin.checked_by) continue;
    totals.set(
      checkin.checked_by,
      (totals.get(checkin.checked_by) ?? 0) + (checkin.points_earned ?? 0)
    );
  }

  return Array.from(totals, ([userId, points]) => ({
    userId,
    name: names.get(userId),
    points,
  })).sort((a, b) => b.points - a.points);
}
