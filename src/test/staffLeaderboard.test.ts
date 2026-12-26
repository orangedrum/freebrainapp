import { describe, it, expect } from "vitest";
import { buildStaffLeaderboard } from "@/features/pro/checkin/staffLeaderboard";
import type { OrgCheckin } from "@/features/pro/checkin/useOrgCheckins";

/**
 * buildStaffLeaderboard (PRO_B2B_PLAN 2.8): proxy check-in points must
 * rank the STAFF who recorded them — highest first — and never credit a
 * row that has no recorder.
 */
const checkin = (overrides: Partial<OrgCheckin>): OrgCheckin => ({
  id: "c1",
  managed_freebrainer_id: "r1",
  checkin_date: "2026-12-22",
  points_earned: 10,
  checked_by: "faculty-1",
  ...overrides,
});

describe("buildStaffLeaderboard (PRO_B2B_PLAN 2.8)", () => {
  it("sums points per recorder and sorts descending", () => {
    const entries = buildStaffLeaderboard(
      [
        checkin({ id: "c1", checked_by: "faculty-1", points_earned: 10 }),
        checkin({ id: "c2", checked_by: "director-1", points_earned: 10 }),
        checkin({ id: "c3", checked_by: "director-1", points_earned: 10 }),
        checkin({ id: "c4", checked_by: "director-1", points_earned: 10 }),
      ],
      new Map([
        ["faculty-1", "Dr. Fac"],
        ["director-1", "Dir"],
      ])
    );

    expect(entries).toEqual([
      { userId: "director-1", name: "Dir", points: 30 },
      { userId: "faculty-1", name: "Dr. Fac", points: 10 },
    ]);
  });

  it("skips rows with no recorder (legacy/anonymous check-ins)", () => {
    const entries = buildStaffLeaderboard(
      [
        checkin({ id: "c1", checked_by: null }),
        checkin({ id: "c2", checked_by: "faculty-1", points_earned: 10 }),
      ],
      new Map()
    );

    expect(entries).toEqual([{ userId: "faculty-1", name: undefined, points: 10 }]);
  });

  it("treats a null points_earned as zero and leaves missing names undefined", () => {
    const entries = buildStaffLeaderboard(
      [checkin({ id: "c1", checked_by: "faculty-1", points_earned: null })],
      new Map()
    );

    expect(entries).toEqual([{ userId: "faculty-1", name: undefined, points: 0 }]);
  });

  it("returns an empty list when nobody recorded anything", () => {
    expect(buildStaffLeaderboard([], new Map())).toEqual([]);
  });
});
