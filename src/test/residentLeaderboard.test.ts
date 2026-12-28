import { describe, it, expect } from "vitest";
import { buildResidentLeaderboard } from "@/features/pro/checkin/residentLeaderboard";
import type { OrgCheckin } from "@/features/pro/checkin/useOrgCheckins";

const checkin = (id: string, residentId: string, date: string, points: number): OrgCheckin => ({
  id,
  managed_freebrainer_id: residentId,
  checkin_date: date,
  points_earned: points,
  checked_by: "dev-staff-sam",
});

describe("buildResidentLeaderboard", () => {
  it("ranks residents by distinct check-in days, tie-broken by points", () => {
    const entries = buildResidentLeaderboard(
      [
        checkin("c1", "r1", "2026-12-25", 10),
        checkin("c2", "r1", "2026-12-24", 10),
        checkin("c3", "r2", "2026-12-25", 10),
        checkin("c4", "r1", "2026-12-24", 10), // same-day re-record: no new day
      ],
      [
        { id: "r1", display_name: "Avery Preview" },
        { id: "r2", display_name: "Robin Sample" },
      ]
    );

    expect(entries).toEqual([
      { residentId: "r1", name: "Avery Preview", days: 2, points: 30 },
      { residentId: "r2", name: "Robin Sample", days: 1, points: 10 },
    ]);
  });

  it("includes roster residents with no check-ins (0 days)", () => {
    const entries = buildResidentLeaderboard([], [
      { id: "r1", display_name: "Avery Preview" },
      { id: "r2", display_name: "Robin Sample" },
    ]);

    expect(entries).toEqual([
      { residentId: "r1", name: "Avery Preview", days: 0, points: 0 },
      { residentId: "r2", name: "Robin Sample", days: 0, points: 0 },
    ]);
  });

  it("handles null points_earned without throwing", () => {
    const entries = buildResidentLeaderboard(
      [{ id: "c1", managed_freebrainer_id: "r1", checkin_date: "2026-12-25", points_earned: null, checked_by: null }],
      [{ id: "r1", display_name: "Avery Preview" }]
    );
    expect(entries[0].points).toBe(0);
  });
});
