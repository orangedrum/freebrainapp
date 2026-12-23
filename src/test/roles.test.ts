import { describe, it, expect } from "vitest";
import { isCaregiverRole, isProRole, PRO_ROLES } from "@/lib/roles";

/**
 * isCaregiverRole — the Profile page's Me/Them gate (useProfileData) .
 *
 * Regression guard for the 2026-12-22 walkthrough report: "logged in as
 * faculty on an org, no Them tab in my Me page". The old inline list was
 * `caregiver | pro | brainlover` and never learned about the `b2b_*` Pro
 * roles, so every director/faculty/trainer got the FreeBrainer layout
 * instead of the tabbed profile.
 */
describe("isCaregiverRole", () => {
  it("includes the consumer caregiver roles", () => {
    expect(isCaregiverRole("caregiver")).toBe(true);
    expect(isCaregiverRole("pro")).toBe(true);
    expect(isCaregiverRole("brainlover")).toBe(true);
  });

  it("includes ALL Pro b2b_* roles — the Them-tab regression", () => {
    expect(isCaregiverRole("b2b_director")).toBe(true);
    expect(isCaregiverRole("b2b_faculty")).toBe(true);
    expect(isCaregiverRole("b2b_trainer")).toBe(true);
  });

  it("excludes FreeBrainer, admin and unknown values", () => {
    expect(isCaregiverRole("freebrainer")).toBe(false);
    expect(isCaregiverRole("admin")).toBe(false);
    expect(isCaregiverRole("managed_freebrainer")).toBe(false);
    expect(isCaregiverRole("something_new")).toBe(false);
    expect(isCaregiverRole(null)).toBe(false);
    expect(isCaregiverRole("")).toBe(false);
  });
});

describe("PRO_ROLES", () => {
  it("holds exactly the three Pro role identifiers", () => {
    expect([...PRO_ROLES]).toEqual(["b2b_director", "b2b_faculty", "b2b_trainer"]);
    // isProRole is re-exported from ProGuard (proIsolation.test covers it);
    // assert the lib copy agrees so both entry points can't drift.
    expect(isProRole("b2b_faculty")).toBe(true);
    expect(isProRole("brainlover")).toBe(false);
  });
});
