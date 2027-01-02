import { describe, it, expect, beforeEach } from "vitest";
import {
  captureReferralFromUrl,
  getPendingReferral,
  savePendingReferral,
  PENDING_REFERRAL_KEY,
} from "@/lib/referralCapture";

describe("referralCapture (Phase 4 PromoteKit bridge)", () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as unknown as { promorek_referral?: string }).promorek_referral;
  });

  it("captures ?ref= from the URL and persists it", () => {
    expect(captureReferralFromUrl("?ref=DIR123ABC")).toBe("DIR123ABC");
    expect(localStorage.getItem(PENDING_REFERRAL_KEY)).toBe("DIR123ABC");
    expect(getPendingReferral()).toBe("DIR123ABC");
  });

  it("prefers the PromoteKit script value when present", () => {
    savePendingReferral("OURCODE1");
    (window as unknown as { promorek_referral?: string }).promorek_referral = "PK_REF_9";
    expect(getPendingReferral()).toBe("PK_REF_9");
  });

  it("rejects malformed codes", () => {
    expect(captureReferralFromUrl("?ref=bad%20code!")).toBeNull();
    expect(localStorage.getItem(PENDING_REFERRAL_KEY)).toBeNull();
    expect(captureReferralFromUrl("?other=1")).toBeNull();
  });
});
