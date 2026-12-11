import { describe, it, expect } from "vitest";
import {
  PRO_FEATURES,
  isProFeatureEnabled,
  type ProFeature,
} from "@/lib/featureFlags";
import { isProRole } from "@/components/auth/ProGuard";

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
