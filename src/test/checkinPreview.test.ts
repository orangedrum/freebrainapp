import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { summarizeCheckIns, type CheckInRow } from "@/lib/checkinStats";
import { getDevCheckInHistory } from "@/lib/devCheckInHistory";
import { mockSupabaseClient } from "@/lib/mockSupabase";

/** ISO date `daysAgo` days before today, in the local timezone. */
function dateDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

describe("summarizeCheckIns", () => {
  it("counts an unbroken run back from yesterday as the streak", () => {
    const rows: CheckInRow[] = [1, 2, 3, 4].map((daysAgo) => ({
      checkin_date: dateDaysAgo(daysAgo),
      checkin_status: "moved",
    }));
    expect(summarizeCheckIns(rows).streak).toBe(4);
  });

  it("stops at a gap longer than one day", () => {
    const rows: CheckInRow[] = [
      { checkin_date: dateDaysAgo(1), checkin_status: "moved" },
      { checkin_date: dateDaysAgo(2), checkin_status: "moved" },
      { checkin_date: dateDaysAgo(5), checkin_status: "moved" },
    ];
    expect(summarizeCheckIns(rows).streak).toBe(2);
  });

  it("tallies moved / rest / flare independently of ordering", () => {
    const rows: CheckInRow[] = [
      { checkin_date: dateDaysAgo(1), checkin_status: "rest_day" },
      { checkin_date: dateDaysAgo(2), checkin_status: "moved" },
      { checkin_date: dateDaysAgo(3), checkin_status: "flare_up" },
      { checkin_date: dateDaysAgo(4), checkin_status: "moved" },
    ];
    expect(summarizeCheckIns(rows).stats).toEqual({ moved: 2, rest: 1, flare: 1 });
  });

  it("returns zeros for no check-ins instead of throwing", () => {
    expect(summarizeCheckIns([])).toEqual({
      streak: 0,
      stats: { moved: 0, rest: 0, flare: 0 },
      journals: [],
    });
  });
});

describe("getDevCheckInHistory (preview seed)", () => {
  beforeEach(() => {
    localStorage.removeItem("dev_table_daily_checkins");
  });

  afterEach(() => {
    localStorage.removeItem("dev_table_daily_checkins");
  });

  it("seeds 30 past days once and never duplicates them", () => {
    const first = getDevCheckInHistory("dev-user-id");
    expect(first).toHaveLength(30);
    expect(first.every((row) => row.checkin_date !== dateDaysAgo(0))).toBe(true);

    getDevCheckInHistory("dev-user-id");
    expect(getDevCheckInHistory("dev-user-id")).toHaveLength(30);
  });

  it("leaves real account ids alone", () => {
    expect(getDevCheckInHistory("3f1c8e2a-0000-4000-8000-000000000000")).toHaveLength(0);
  });
});

describe("mock client .or()", () => {
  beforeEach(() => {
    localStorage.setItem(
      "dev_table_teams",
      JSON.stringify([
        { id: "t1", code: "ALPHA" },
        { id: "t2", code: "BETA" },
      ])
    );
  });

  afterEach(() => {
    localStorage.removeItem("dev_table_teams");
  });

  it("ORs clauses together instead of throwing", async () => {
    // The mock builder exposes `then` but is not a PromiseLike (its `then`
    // takes required args), so TypeScript will not await it directly.
    const query = mockSupabaseClient
      .from("teams")
      .select("*")
      .or("code.eq.ALPHA,code.eq.NOPE") as unknown as Promise<{
      data: Array<{ id: string; code: string }>;
    }>;
    const { data } = await query;
    expect(data).toHaveLength(1);
    expect(data[0].id).toBe("t1");
  });
});
