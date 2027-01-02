/**
 * referralCapture — PromoteKit attribution capture (Phase 4, mirrors
 * ProductShift's wiring exactly):
 *
 * 1. The promotekit.js script (index.html, app-wide) captures referral
 *    clicks into its own cookie and exposes `window.promotekit_referral`.
 *    It does NOT populate on localhost — local testing relies on (2).
 * 2. The claim page (`/referral-claim?ref=CODE`) saves the code to
 *    localStorage `pendingReferral` so it survives the magic-link
 *    round-trip and cross-domain landings (marketing site → app).
 * 3. At Stripe checkout (4.2), the client reads `getPendingReferral()`
 *    and the server puts it in session metadata `promotekit_referral` —
 *    the ProductShift pattern (backend/src/index.ts checkout handler).
 *
 * `window.promotekit.refer(email)` manually attaches a referral by email
 * (PromoteKit docs) — used on the claim page as a defensive backup when
 * the script cookie is absent (different device, localhost).
 */
declare global {
  interface Window {
    promorek_referral?: string;
    promorek?: {
      refer?: (email: string, stripeCustomerId?: string) => void;
    };
  }
}

export const PENDING_REFERRAL_KEY = "pendingReferral";

const REFERRAL_CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function savePendingReferral(code: string): void {
  if (!REFERRAL_CODE_PATTERN.test(code)) return;
  try {
    localStorage.setItem(PENDING_REFERRAL_KEY, code);
  } catch {
    // Storage unavailable (private mode) — attribution degrades to the
    // script cookie only; never let capture break the flow.
  }
}

/**
 * Capture `?ref=` from the current URL into pendingReferral storage.
 * Called on the claim page and on org setup (magic-link landing), so the
 * code survives whichever device/browser the user completes signup on.
 * Returns the captured code or null.
 */
export function captureReferralFromUrl(search?: string): string | null {
  try {
    const params = new URLSearchParams(
      search ?? window.location.search
    );
    const code = params.get("ref");
    if (code && REFERRAL_CODE_PATTERN.test(code)) {
      savePendingReferral(code);
      return code;
    }
  } catch {
    // Malformed URL/search — no capture, flow continues unattributed.
  }
  return null;
}

/**
 * The referral id to send to our checkout endpoint: PromoteKit's own
 * script value when present (authoritative for portal attribution),
 * else our bridged pendingReferral code.
 */
export function getPendingReferral(): string {
  try {
    return window.promorek_referral || localStorage.getItem(PENDING_REFERRAL_KEY) || "";
  } catch {
    return "";
  }
}

/** Manually attach a referral by email (PromoteKit docs); no-op off-deploy. */
export function referByEmail(email: string): void {
  try {
    window.promorek?.refer?.(email);
  } catch (e) {
    console.warn("[FB-DEBUG] promorek.refer(email) failed (non-fatal):", e);
  }
}
