/**
 * Feature flags — FreeBrain Pro (B2B) features.
 *
 * AGENTS.md §13.3: every Pro feature is gated by role + flag, and every
 * flag is OFF by default. Flags are env-driven (Vercel: `VITE_PRO_*`) and
 * read once at module load — changing one requires a redeploy; there is
 * deliberately no runtime toggle.
 *
 * A flag being "true" is necessary but not sufficient for Pro UI to show:
 * ProGuard role checks are the second gate.
 */

const isFlagEnabled = (envValue: unknown): boolean => envValue === "true";

export const PRO_FEATURES = {
  /** Stripe checkout / portal / invoices (Pro org billing). */
  stripe: isFlagEnabled(import.meta.env.VITE_PRO_STRIPE_ENABLED),
  /** PromoteKit affiliate codes + attribution + credits. */
  affiliate: isFlagEnabled(import.meta.env.VITE_PRO_AFFILIATE_ENABLED),
  /** Content-view credits for videos. */
  contentCredits: isFlagEnabled(import.meta.env.VITE_PRO_CONTENT_CREDITS_ENABLED),
} as const;

export type ProFeature = keyof typeof PRO_FEATURES;

/** Single read point for Pro feature flags — never read env vars directly. */
export const isProFeatureEnabled = (feature: ProFeature): boolean =>
  PRO_FEATURES[feature];
