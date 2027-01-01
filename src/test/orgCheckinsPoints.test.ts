import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import { useOrgCheckins } from "@/features/pro/checkin/useOrgCheckins";
import { addFreeBrainPoints } from "@/lib/scoreManager";
import { makeFakeClient, type FakeTables, type FailFn } from "./fakeSupabase";

/**
 * useOrgCheckins recordCheckIn (PRO_B2B_PLAN 2.8): the FIRST record of a
 * resident-day credits the recorder's own FreeBrain score; re-records are
 * updates on the UNIQUE(resident, date) row and must never double-credit,
 * and the resident is never credited. Also covers myPoints + the staff
 * leaderboard read.
 */
const fromMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({ supabase: { from: fromMock } }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "faculty-1" } }),
}));
vi.mock("@/lib/scoreManager", () => ({
  addFreeBrainPoints: vi.fn(async () => 430),
  getFreeBrainScore: vi.fn(async () => 420),
}));

let tables: FakeTables;
let failExec: FailFn | null;

beforeEach(() => {
  tables = { managed_checkins: [], profiles: [], daily_checkins: [] };
  failExec = null;
  fromMock.mockReset();
  vi.mocked(addFreeBrainPoints).mockClear();
  const client = makeFakeClient(tables, (t, mode) =>
    failExec ? failExec(t, mode) : null
  );
  fromMock.mockImplementation((table: string) => client.from(table));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useOrgCheckins — proxy points credit (PRO_B2B_PLAN 2.8)", () => {
  it("credits the recorder once for a new resident-day", async () => {
    const { result } = renderHook(() => useOrgCheckins("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let ok = false;
    await act(async () => {
      ok = await result.current.recordCheckIn("resident-1");
    });

    expect(ok).toBe(true);
    expect(tables.managed_checkins).toHaveLength(1);
    expect(tables.managed_checkins[0]).toMatchObject({
      managed_freebrainer_id: "resident-1",
      org_id: "org-1",
      checked_by: "faculty-1",
      points_earned: 10,
    });
    expect(vi.mocked(addFreeBrainPoints)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(addFreeBrainPoints)).toHaveBeenCalledWith("faculty-1", 10);
  });

  it("mirrors the check-in into daily_checkins so roster/drawer/weekly surfaces see it", async () => {
    const { result } = renderHook(() => useOrgCheckins("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.recordCheckIn("resident-1");
    });
    // Same-day re-record must upsert the mirror row, never duplicate it.
    await act(async () => {
      await result.current.recordCheckIn("resident-1");
    });

    expect(tables.managed_checkins).toHaveLength(1);
    expect(tables.daily_checkins).toHaveLength(1);
    expect(tables.daily_checkins[0]).toMatchObject({
      user_id: "resident-1",
      moved: true,
      checkin_status: "moved",
      points_earned: 10,
    });
    expect(tables.daily_checkins[0].checkin_date).toBeTruthy();
  });

  it("never double-credits a same-day re-record", async () => {
    const { result } = renderHook(() => useOrgCheckins("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.recordCheckIn("resident-1");
    });
    await act(async () => {
      await result.current.recordCheckIn("resident-1");
    });

    expect(tables.managed_checkins).toHaveLength(1);
    expect(vi.mocked(addFreeBrainPoints)).toHaveBeenCalledTimes(1);
    expect(result.current.totalPoints).toBe(10);
  });

  it("credits each new resident-day separately", async () => {
    const { result } = renderHook(() => useOrgCheckins("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.recordCheckIn("resident-1");
    });
    await act(async () => {
      await result.current.recordCheckIn("resident-2");
    });

    expect(tables.managed_checkins).toHaveLength(2);
    expect(vi.mocked(addFreeBrainPoints)).toHaveBeenCalledTimes(2);
    expect(result.current.totalPoints).toBe(20);
    expect(result.current.myPoints).toBe(20);
  });

  it("skips the credit (never double-counts) when the pre-check fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    failExec = (_table, mode) => (mode === "maybeSingle" ? "simulated read failure" : null);

    const { result } = renderHook(() => useOrgCheckins("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let ok = false;
    await act(async () => {
      ok = await result.current.recordCheckIn("resident-1");
    });

    // The check-in still records; only the points are withheld.
    expect(ok).toBe(true);
    expect(tables.managed_checkins).toHaveLength(1);
    expect(vi.mocked(addFreeBrainPoints)).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      "[FB-DEBUG] managed check-in pre-check failed:",
      "simulated read failure"
    );
  });

  it("returns false without crediting when the managed insert fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    failExec = (table, mode) =>
      table === "managed_checkins" && mode === "insert" ? "simulated insert failure" : null;

    const { result } = renderHook(() => useOrgCheckins("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let ok = true;
    await act(async () => {
      ok = await result.current.recordCheckIn("resident-1");
    });

    // No managed row landed → no daily mirror, no credit, honest false.
    expect(ok).toBe(false);
    expect(tables.managed_checkins).toHaveLength(0);
    expect(tables.daily_checkins).toHaveLength(0);
    expect(vi.mocked(addFreeBrainPoints)).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      "[FB-DEBUG] recordCheckIn failed: managed write did not complete"
    );
  });

  it("returns false without writing when there is no org", async () => {
    const { result } = renderHook(() => useOrgCheckins(null));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let ok = true;
    await act(async () => {
      ok = await result.current.recordCheckIn("resident-1");
    });

    expect(ok).toBe(false);
    expect(tables.managed_checkins).toHaveLength(0);
    expect(vi.mocked(addFreeBrainPoints)).not.toHaveBeenCalled();
  });

  it("builds the staff leaderboard from recorded check-ins and profile names", async () => {
    tables.managed_checkins = [
      {
        id: "seed-1",
        managed_freebrainer_id: "resident-9",
        org_id: "org-1",
        checked_by: "director-1",
        checkin_date: "2026-12-20",
        points_earned: 30,
      },
    ];
    tables.profiles = [
      { user_id: "director-1", display_name: "Dir" },
      { user_id: "faculty-1", display_name: "Dr. Fac" },
    ];

    const { result } = renderHook(() => useOrgCheckins("org-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.recordCheckIn("resident-1");
    });

    expect(result.current.staffLeaderboard).toEqual([
      { userId: "director-1", name: "Dir", points: 30 },
      { userId: "faculty-1", name: "Dr. Fac", points: 10 },
    ]);
    expect(result.current.myPoints).toBe(10);
  });
});
