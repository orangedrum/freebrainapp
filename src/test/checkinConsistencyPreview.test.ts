import { describe, it, expect, beforeEach, vi } from "vitest";
import { mockSupabaseClient } from "@/lib/mockSupabase";
import { seedDevProTables } from "@/lib/devBypassProSeed";
import { readTable, writeTable } from "@/lib/mockTables";
import { fetchResidentCheckinDays } from "@/lib/orgScope";

// The union helper reads through `@/lib/supabase` — point it at the
// real mock client so this test exercises the actual preview path.
vi.mock("@/lib/supabase", async () => {
  const { mockSupabaseClient } = await import("@/lib/mockSupabase");
  return { supabase: mockSupabaseClient };
});

/**
 * One resident check-in = one event in TWO tables (`managed_checkins`
 * for the Pro dashboard, `daily_checkins` for roster/status/drawer/
 * weekly chart). These tests run the REAL mock client (not the fake
 * used by hook tests) to prove the seed + record-time mirror +
 * seed reconciliation keep both sides in agreement — the regression
 * behind "checked in on the landing screen, unchecked in Faculty Tools."
 */

function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type Row = Record<string, unknown>;

type MockClient = {
  from(table: string): {
    upsert(
      data: Record<string, unknown>,
      opts?: Record<string, unknown>
    ): Promise<{ error: unknown }>;
    insert(data: Record<string, unknown>): Promise<{ error: unknown }>;
  };
};

function dailyFor(residentId: string, date: string): Row[] {
  return (readTable("daily_checkins") as Row[]).filter(
    (r) => r.user_id === residentId && r.checkin_date === date
  );
}

function managedFor(residentId: string, date: string): Row[] {
  return (readTable("managed_checkins") as Row[]).filter(
    (r) => r.managed_freebrainer_id === residentId && r.checkin_date === date
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("dev_bypass_auth", "true");
});

describe("preview check-in consistency (managed_checkins ⇄ daily_checkins)", () => {
  it("seeds both tables in agreement for the residents", () => {
    seedDevProTables();
    const today = localDate(0);
    const yesterday = localDate(-1);
    // Alpha: moved today in both. Beta: moved yesterday in both, none today.
    expect(dailyFor("dev-mfb-alpha", today)).toHaveLength(1);
    expect(managedFor("dev-mfb-alpha", today)).toHaveLength(1);
    expect(dailyFor("dev-mfb-beta", yesterday)).toHaveLength(1);
    expect(managedFor("dev-mfb-beta", yesterday)).toHaveLength(1);
    expect(dailyFor("dev-mfb-beta", today)).toHaveLength(0);
    expect(managedFor("dev-mfb-beta", today)).toHaveLength(0);
  });

  it("heals a managed-only recording (recorded before the mirror existed)", () => {
    seedDevProTables();
    // Simulate a pre-fix landing recording for Beta today: managed row only.
    writeTable("managed_checkins", [
      ...(readTable("managed_checkins") as Row[]),
      {
        id: "user-recorded-beta-today",
        org_id: "dev-org-pro",
        managed_freebrainer_id: "dev-mfb-beta",
        checked_by: "dev-staff-rosa",
        checkin_date: localDate(0),
        checkin_status: "moved",
        points_earned: 10,
        created_at: new Date().toISOString(),
      },
    ]);
    expect(dailyFor("dev-mfb-beta", localDate(0))).toHaveLength(0);

    seedDevProTables();

    expect(dailyFor("dev-mfb-beta", localDate(0))).toHaveLength(1);
    // Idempotent: a second seed run adds nothing.
    seedDevProTables();
    expect(dailyFor("dev-mfb-beta", localDate(0))).toHaveLength(1);
  });

  it("heals a daily-only recording (Faculty Tools check-in modal) without touching seed history totals", async () => {
    seedDevProTables();
    const managedBefore = (readTable("managed_checkins") as Row[]).length;

    // Simulate the modal's write: a daily row with a generated (non-seed) id.
    const { error } = await (mockSupabaseClient as unknown as MockClient)
      .from("daily_checkins")
      .upsert(
        {
          user_id: "dev-mfb-beta",
          checkin_date: localDate(0),
          moved: true,
          checkin_status: "moved",
          duration_minutes: 25,
          movement_type: "Guided Video",
          notes: "",
          points_earned: 50,
        },
        { onConflict: "user_id,checkin_date" }
      );
    expect(error).toBeNull();
    expect(managedFor("dev-mfb-beta", localDate(0))).toHaveLength(0);

    seedDevProTables();

    const healed = managedFor("dev-mfb-beta", localDate(0));
    expect(healed).toHaveLength(1);
    expect(healed[0].org_id).toBe("dev-org-pro");
    // Exactly one new managed row — the 28-day seed history was NOT backfilled.
    expect((readTable("managed_checkins") as Row[]).length).toBe(managedBefore + 1);
  });

  it("union read returns managed-only days (the prod roster case)", async () => {
    seedDevProTables();
    // Managed-only day for Beta (mirror blocked/absent): the union read
    // the roster now uses must still surface it.
    writeTable("managed_checkins", [
      ...(readTable("managed_checkins") as Row[]),
      {
        id: "managed-only-beta",
        org_id: "dev-org-pro",
        managed_freebrainer_id: "dev-mfb-beta",
        checked_by: "dev-staff-rosa",
        checkin_date: localDate(0),
        checkin_status: "moved",
        points_earned: 10,
        created_at: new Date().toISOString(),
      },
    ]);

    const days = await fetchResidentCheckinDays(
      ["dev-mfb-alpha", "dev-mfb-beta"],
      localDate(-30)
    );
    const betaToday = days.filter(
      (d) => d.user_id === "dev-mfb-beta" && d.checkin_date === localDate(0)
    );
    expect(betaToday).toHaveLength(1);
    expect(betaToday[0].moved).toBe(true);
    // No duplicate (resident, date) pairs across the union.
    const keys = days.map((d) => `${d.user_id}|${d.checkin_date}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("runtime flow mirror ensures the managed row after a daily-only write", async () => {
    seedDevProTables();
    // The full flow's write shape: daily row only — managed absent.
    const { error } = await (mockSupabaseClient as unknown as MockClient)
      .from("daily_checkins")
      .insert({
        user_id: "dev-mfb-beta",
        checkin_date: localDate(0),
        moved: true,
        checkin_status: "moved",
        duration_minutes: 25,
        movement_type: "Guided Video",
        notes: "",
        points_earned: 50,
      });
    expect(error).toBeNull();
    expect(managedFor("dev-mfb-beta", localDate(0))).toHaveLength(0);

    const { ensureManagedCheckin } = await import("@/lib/checkinMirror");
    const params = {
      residentId: "dev-mfb-beta",
      checkinDate: localDate(0),
      checkinStatus: "moved",
      checkedBy: "dev-staff-rosa",
      movementType: "Guided Video",
    };

    // First call inserts the managed row the landing badge reads.
    expect(await ensureManagedCheckin(params)).toBe(true);
    const mirrored = managedFor("dev-mfb-beta", localDate(0));
    expect(mirrored).toHaveLength(1);
    expect(mirrored[0].org_id).toBe("dev-org-pro");
    expect(mirrored[0].checked_by).toBe("dev-staff-rosa");
    expect(mirrored[0].checkin_status).toBe("moved");

    // Idempotent: a second call never duplicates the resident-day row.
    expect(await ensureManagedCheckin(params)).toBe(false);
    expect(managedFor("dev-mfb-beta", localDate(0))).toHaveLength(1);

    // Re-record with a different status refreshes the existing managed row
    // (S3): the two tables must not disagree on moved vs rest_day.
    expect(
      await ensureManagedCheckin({
        ...params,
        checkinStatus: "rest_day",
        movementType: "Rest Day",
      })
    ).toBe(false);
    const refreshed = managedFor("dev-mfb-beta", localDate(0));
    expect(refreshed).toHaveLength(1);
    expect(refreshed[0].checkin_status).toBe("rest_day");
    expect(refreshed[0].movement_type).toBe("Rest Day");
    expect(refreshed[0].points_earned).toBe(10);

    // A linked (non-hosted) resident has no managed row — skipped, and
    // nothing is inserted for them.
    const before = (readTable("managed_checkins") as Row[]).length;
    expect(
      await ensureManagedCheckin({
        ...params,
        residentId: "11111111-1111-4111-8111-111111111111",
      })
    ).toBe(false);
    expect((readTable("managed_checkins") as Row[]).length).toBe(before);
  });
});
