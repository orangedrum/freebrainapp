/**
 * One-time "has this Pro member seen the welcome?" flag.
 *
 * Kept out of `B2bWelcome.tsx` so that file exports only its component (fast
 * refresh), and so the dashboard can read the flag without importing the
 * component itself.
 *
 * Keyed by user id: this device, this account. The welcome is an explanation,
 * not a gate — losing the flag only means it shows once more.
 */

const flagKey = (userId: string) => `fb_b2b_welcome_seen_${userId}`;

export function hasSeenB2bWelcome(userId: string): boolean {
  return localStorage.getItem(flagKey(userId)) === "1";
}

export function markB2bWelcomeSeen(userId: string): void {
  localStorage.setItem(flagKey(userId), "1");
}
