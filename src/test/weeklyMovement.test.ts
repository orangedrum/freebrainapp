import { describe, it, expect } from "vitest";
import {
  buildWeeklyMovement,
  weekStartOf,
  type DailyMovementRow,
} from "@/features/pro/checkin/weeklyMovement";
import { readTable } from "@/lib/mockTables";
import { seedDevProTables } from "@/lib/devBypassProSeed";

function row(overrides: Partial<DailyMovementRow>): DailyMovementRow {
  return {
    user_id: "resident-a",
    checkin_date: "2026-12-21", // Monday
    duration_minutes: 20,
    moved: true,
    symptom_levels: { energy: 6, pain: 4 },
    ...overrides,
  };
}

describe("weekStartOf", () => {
  it("maps every weekday to the Monday of its week", () => {
    // 2026-12-21 is a Monday; 2026-12-27 is the Sunday of the same week.
    expect(weekStartOf("2026-12-21")).toBe("2026-12-21");
    expect(weekStartOf("2026-12-23")).toBe("2026-12-21");
    expect(weekStartOf("2026-12-27")).toBe("2026-12-21");
    expect(weekStartOf("2026-12-28")).toBe("2026-12-28");
    expect(weekStartOf("not-a-date")).toBeNull();
  });
});

describe("buildWeeklyMovement (merged weekly Movement Insights)", () => {
  const today = new Date(2026, 11, 23); // Wed 2026-12-23, local

  it("averages movement minutes and wellness across residents per week", () => {
    const rows: DailyMovementRow[] = [
      row({ user_id: "a", checkin_date: "2026-12-21", duration_minutes: 30, symptom_levels: { x: 4, y: 6 } }),
      row({ user_id: "b", checkin_date: "2026-12-22", duration_minutes: 10, symptom_levels: { x: 8 } }),
      row({ user_id: "a", checkin_date: "2026-12-14", duration_minutes: 20, symptom_levels: { x: 5 } }),
    ];
    const points = buildWeeklyMovement(rows, { weeks: 2, today });
    expect(points).toHaveLength(2);
    const current = points[1];
    expect(current.weekStart).toBe("2026-12-21");
    expect(current.avgMovementMinutes).toBe(20); // (30 + 10) / 2
    expect(current.checkinsPerWeek).toBe(2);
    expect(current.symptomSeverity).toBe(6.5); // mean(4,6 then 8) per row → (5 + 8) / 2
    expect(current.movementConsistencyPercent).toBe(14); // 2 resident-days / (2 residents × 7)
    expect(points[0].symptomSeverity).toBe(5);
  });

  it("keeps empty weeks as zero marks and severity as null (no guessed symptom)", () => {
    const points = buildWeeklyMovement([], { weeks: 4, today });
    expect(points).toHaveLength(4);
    expect(points.every((p) => p.avgMovementMinutes === 0 && p.symptomSeverity === null)).toBe(true);
  });

  it("ignores rows outside the requested window and unparseable dates", () => {
    const rows = [
      row({ checkin_date: "2026-01-05" }),
      row({ checkin_date: "garbage" }),
    ];
    const points = buildWeeklyMovement(rows, { weeks: 2, today });
    expect(points.reduce((sum, p) => sum + p.checkinsPerWeek, 0)).toBe(0);
  });
});

describe("seeded resident daily_checkins (shared by roster, weekly card, drawer)", () => {
  it("seeds both residents with today/yesterday alignment to managed_checkins", () => {
    localStorage.setItem("dev_bypass_auth", "true");
    seedDevProTables();
    const rows: DailyMovementRow[] = readTable("daily_checkins").filter(
      (r: DailyMovementRow) => r.user_id === "dev-mfb-alpha" || r.user_id === "dev-mfb-beta"
    );
    expect(rows.length).toBeGreaterThan(40);

    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;

    const alphaToday = rows.find((r) => r.user_id === "dev-mfb-alpha" && r.checkin_date === todayStr);
    expect(alphaToday).toBeTruthy();
    expect(alphaToday?.moved).toBe(true);
    expect(rows.some((r) => r.user_id === "dev-mfb-beta" && r.checkin_date === todayStr)).toBe(false);
    expect(rows.some((r) => r.user_id === "dev-mfb-beta" && r.checkin_date === yesterdayStr)).toBe(true);

    const weekly = buildWeeklyMovement(rows, { weeks: 4 });
    expect(weekly).toHaveLength(4);
    expect(weekly[3].checkinsPerWeek).toBeGreaterThan(0);
    expect(weekly[3].symptomSeverity).not.toBeNull();
  });
});
