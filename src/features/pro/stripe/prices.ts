/**
 * Stripe price catalogue (Phase 4) — the FreeBrain Pro account's three
 * seat-pack prices. Test-mode IDs (created 2027-01-01 on the FreeBrain
 * Stripe account); swap for the live-mode IDs of the same prices at
 * go-live. The Edge Function keeps its own allowlist copy
 * (supabase/functions/stripe-create-checkout) — keep the two in sync.
 *
 * Model: one product, package pricing by seat packs. Quantity at
 * checkout = number of packs; tier discounts come from the pack size
 * ($9.90/seat at 10, $9.00 at 25, $7.98 at 50).
 */

export interface StripeTier {
  key: "starter" | "growth" | "scale";
  priceId: string;
  seatsPerPack: number;
  amountUsd: number;
}

export const STRIPE_TIERS: StripeTier[] = [
  { key: "starter", priceId: "price_1UtVZyPRNyKsWRtEB5neqAp8", seatsPerPack: 10, amountUsd: 99 },
  { key: "growth", priceId: "price_1UtVlgPRNyKsWRtEMnLv0cHU", seatsPerPack: 25, amountUsd: 225 },
  { key: "scale", priceId: "price_1UtVmoPRNyKsWRtEomIaoly3", seatsPerPack: 50, amountUsd: 399 },
];

/** Total seats for a pack quantity on a tier (checkout summary). */
export function seatsForPacks(tier: StripeTier, packs: number): number {
  return tier.seatsPerPack * packs;
}
