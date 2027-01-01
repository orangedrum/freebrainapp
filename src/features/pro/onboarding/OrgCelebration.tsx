import { CelebrationConfetti } from "@/hooks/useCelebration";

/**
 * OrgCelebration — one-shot confetti on org creation success (plan 2.6).
 *
 * Mounted ONLY from OrgCreation's success path (an event handler, not a
 * render), so it fires exactly once per created org. The one-shot canvas
 * mechanics live in the shared CelebrationConfetti (plan 3.1).
 */
export function OrgCelebration() {
  return <CelebrationConfetti />;
}
