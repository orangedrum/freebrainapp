import { describe, it, expect } from "vitest";
import {
  PRO_FEATURES,
  isProFeatureEnabled,
  type ProFeature,
} from "@/lib/featureFlags";
import { isProRole } from "@/components/auth/ProGuard";
import { mockSupabaseClient } from "@/lib/mockSupabase";
import { readTable, writeTable } from "@/lib/mockTables";
import { seedDevProTables } from "@/lib/devBypassProSeed";

/**
 * Pro isolation tests — AGENTS.md §13.3 (flags OFF by default) and
 * docs/ROLES.md §2 (role hierarchy). These guard the two gates that keep
 * FreeBrain Pro invisible to free-tier users.
 */
describe("Pro feature flags (AGENTS.md §13.3 — OFF by default)", () => {
  it("all Pro flags are false when VITE_PRO_* env vars are absent", () => {
    expect(PRO_FEATURES.stripe).toBe(false);
    expect(PRO_FEATURES.affiliate).toBe(false);
    expect(PRO_FEATURES.contentCredits).toBe(false);
  });

  it("isProFeatureEnabled reads through the single flag source", () => {
    const allFeatures: ProFeature[] = ["stripe", "affiliate", "contentCredits"];
    for (const feature of allFeatures) {
      expect(isProFeatureEnabled(feature)).toBe(false);
    }
  });
});

describe("ProGuard role gate (docs/ROLES.md §2)", () => {
  it("allows the three Pro roles", () => {
    expect(isProRole("b2b_director")).toBe(true);
    expect(isProRole("b2b_faculty")).toBe(true);
    expect(isProRole("b2b_trainer")).toBe(true);
  });

  it("blocks free-tier, unknown, and hosted-resident roles", () => {
    expect(isProRole("freebrainer")).toBe(false);
    expect(isProRole("brainlover")).toBe(false);
    expect(isProRole("parent")).toBe(false);
    expect(isProRole("pro")).toBe(false); // legacy professional caregiver — consumer tier
    expect(isProRole("managed_freebrainer")).toBe(false); // hosted — no login
    expect(isProRole("something_new")).toBe(false);
    expect(isProRole(null)).toBe(false);
    expect(isProRole("")).toBe(false);
  });

  it("does not grant Pro access via the admin role string (admins pass through isAdmin instead)", () => {
    expect(isProRole("admin")).toBe(false);
  });
});

/**
 * Dev-bypass Pro preview regression (2026-12-16): the mock upsert's
 * single-column conflict lookup silently clobbered row 0 for COMPOSITE
 * onConflict keys (`managed_freebrainer_id,checkin_date` — a column name
 * that does not exist, so `undefined === undefined` matched every row).
 * Latent for pushSubscriptions, hit directly by the proxy check-in.
 */
describe("mock upsert composite onConflict (proxy check-in)", () => {
  it("updates the matching row and leaves other rows untouched", async () => {
    writeTable("managed_checkins", [
      { id: "row-0", managed_freebrainer_id: "mf-a", checkin_date: "2026-12-16", points_earned: 10 },
      { id: "row-1", managed_freebrainer_id: "mf-b", checkin_date: "2026-12-16", points_earned: 10 },
    ]);

    const { error } = await (mockSupabaseClient.from("managed_checkins").upsert(
      { managed_freebrainer_id: "mf-b", checkin_date: "2026-12-16", points_earned: 10 },
      { onConflict: "managed_freebrainer_id,checkin_date" }
    ) as unknown as Promise<{ error: { message: string } | null }>);
    expect(error).toBeNull();

    const rows = readTable("managed_checkins");
    expect(rows).toHaveLength(2); // upsert must not duplicate
    expect(rows[0].id).toBe("row-0");
    expect(rows[0].managed_freebrainer_id).toBe("mf-a"); // the old bug clobbered THIS row
    expect(rows[1].id).toBe("row-1");
    expect(rows[1].points_earned).toBe(10);
  });

  it("inserts when the conflict pair does not exist yet", async () => {
    writeTable("managed_checkins", []);
    const { error } = await (mockSupabaseClient.from("managed_checkins").upsert(
      { managed_freebrainer_id: "mf-c", checkin_date: "2026-12-16", points_earned: 10 },
      { onConflict: "managed_freebrainer_id,checkin_date" }
    ) as unknown as Promise<{ error: { message: string } | null }>);
    expect(error).toBeNull();
    expect(readTable("managed_checkins")).toHaveLength(1);
  });
});

/**
 * Pro preview seed: admin "Dev: Preview Role" → b2b_director lands on a
 * complete Pro screen (org + 2 residents + check-ins), and the seed never
 * duplicates or overwrites rows the admin created through the UI.
 */
describe("seedDevProTables (dev-bypass Pro preview)", () => {
  it("seeds idempotently and preserves admin-created rows", () => {
    localStorage.setItem("dev_bypass_auth", "true"); // activates dev-bypass mode
    for (const table of ["organizations", "org_memberships", "managed_freebrainers", "managed_checkins"]) {
      localStorage.removeItem(`dev_table_${table}`);
    }

    seedDevProTables();
    seedDevProTables(); // second call must be a no-op

    expect(readTable("organizations")).toHaveLength(1);
    expect(readTable("org_memberships")).toHaveLength(1);
    expect(readTable("managed_freebrainers")).toHaveLength(2);
    expect(readTable("managed_checkins")).toHaveLength(2);
    expect(readTable("managed_checkins").every((r) => r.org_id === "dev-org-pro")).toBe(true);

    // An admin-created resident (UI insert) must survive any later re-seed.
    writeTable("managed_freebrainers", [
      ...readTable("managed_freebrainers"),
      { id: "admin-created", org_id: "dev-org-pro", display_name: "Real Row" },
    ]);
    seedDevProTables();
    const residents = readTable("managed_freebrainers");
    expect(residents).toHaveLength(3);
    expect(residents.some((r) => r.id === "admin-created")).toBe(true);

    // Restore global state for any test that runs after this file.
    localStorage.removeItem("dev_bypass_auth");
    for (const table of ["organizations", "org_memberships", "managed_freebrainers", "managed_checkins"]) {
      localStorage.removeItem(`dev_table_${table}`);
    }
  });
});
