import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { addFreeBrainPoints } from "@/lib/scoreManager";
import { makeFakeClient, type FakeTables, type FailFn } from "./fakeSupabase";

/**
 * addFreeBrainPoints persistence (PRO_B2B_PLAN 2.8): a user WITH a
 * profiles row is updated; a user WITHOUT one (a B2B director/faculty seat
 * that skipped consumer onboarding) gets the row created, because an
 * UPDATE matching 0 rows would silently drop the credit. A failed lookup
 * must keep the old UPDATE path — a read blip can never insert a
 * duplicate row.
 */
const fromMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({
  supabase: { from: fromMock },
  safeSupabaseQuery: async <T>(queryFn: () => Promise<{ data: T | null; error: unknown }>) => {
    try {
      const response = await queryFn();
      if (response.error) return { data: null, error: response.error };
      return response;
    } catch (err) {
      return { data: null, error: err };
    }
  },
}));
vi.mock("@/lib/devBypass", () => ({ isDevBypassUser: () => false }));

let tables: FakeTables;
let failExec: FailFn | null;

beforeEach(() => {
  tables = { profiles: [] };
  failExec = null;
  localStorage.clear();
  fromMock.mockReset();
  const client = makeFakeClient(tables, (t, mode) =>
    failExec ? failExec(t, mode) : null
  );
  fromMock.mockImplementation((table: string) => client.from(table));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("addFreeBrainPoints — profiles row persistence (2.8)", () => {
  it("updates the row of a user who already has a profile", async () => {
    tables.profiles = [{ user_id: "user-1", total_score: 420 }];

    const result = await addFreeBrainPoints("user-1", 10);

    expect(result).toBe(430);
    expect(tables.profiles).toHaveLength(1);
    expect(tables.profiles[0].total_score).toBe(430);
  });

  it("creates the missing row so a B2B seat's credit is not lost", async () => {
    const result = await addFreeBrainPoints("seat-without-profile", 10);

    expect(result).toBe(10);
    expect(tables.profiles).toHaveLength(1);
    expect(tables.profiles[0]).toMatchObject({
      user_id: "seat-without-profile",
      total_score: 10,
    });
  });

  it("keeps the update path when the existence lookup fails", async () => {
    failExec = (_table, mode) => (mode === "maybeSingle" ? "simulated read failure" : null);

    const result = await addFreeBrainPoints("user-1", 10);

    // No row was created from an uncertain read — same behavior as before.
    expect(result).toBe(10);
    expect(tables.profiles).toHaveLength(0);
  });

  it("returns the optimistic score when the persist itself fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    tables.profiles = [{ user_id: "user-1", total_score: 420 }];
    failExec = (_table, mode) => (mode === "update" ? "simulated write failure" : null);

    const result = await addFreeBrainPoints("user-1", 10);

    expect(result).toBe(430);
    expect(tables.profiles[0].total_score).toBe(420);
    expect(warnSpy).toHaveBeenCalledWith(
      "[FB-DEBUG] addFreeBrainPoints Supabase persist error:",
      { message: "simulated write failure" }
    );
  });
});
