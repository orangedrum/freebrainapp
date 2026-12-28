import type { OrgCheckin } from "./useOrgCheckins";

/** One resident's rank on the resident leaderboard. */
export interface ResidentLeaderboardEntry {
  residentId: string;
  name: string;
  /** Distinct check-in days — a same-day re-record never double-counts. */
  days: number;
  /** Sum of `points_earned` on those check-ins. */
  points: number;
}

/** A resident as the roster sees it (id + display name). */
export interface ResidentRef {
  id: string;
  display_name: string;
}

/**
 * buildResidentLeaderboard — ranks the org's residents by check-in days
 * (descending), tie-broken by recorded points. Companion to
 * buildStaffLeaderboard (step 2.8): the staff leaderboard ranks the people
 * who recorded check-ins; this one ranks the residents themselves, for the
 * per-resident view the plan's "eventual" reporting describes.
 *
 * Pure, so the ordering rules are unit-testable without a client.
 */
export function buildResidentLeaderboard(
  checkins: readonly OrgCheckin[],
  residents: readonly ResidentRef[]
): ResidentLeaderboardEntry[] {
  const daysByResident = new Map<string, Set<string>>();
  const pointsByResident = new Map<string, number>();

  for (const row of checkins) {
    if (!row.managed_freebrainer_id) continue;
    const days = daysByResident.get(row.managed_freebrainer_id) ?? new Set<string>();
    days.add(row.checkin_date);
    daysByResident.set(row.managed_freebrainer_id, days);
    pointsByResident.set(
      row.managed_freebrainer_id,
      (pointsByResident.get(row.managed_freebrainer_id) ?? 0) + (row.points_earned ?? 0)
    );
  }

  return residents
    .map((resident) => ({
      residentId: resident.id,
      name: resident.display_name,
      days: daysByResident.get(resident.id)?.size ?? 0,
      points: pointsByResident.get(resident.id) ?? 0,
    }))
    .sort((a, b) => b.days - a.days || b.points - a.points);
}
