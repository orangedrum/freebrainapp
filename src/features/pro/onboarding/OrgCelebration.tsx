import { useEffect, useState } from "react";
import Confetti from "react-confetti";

/** How long the celebration runs before the canvas unmounts (ms). */
const CELEBRATION_MS = 2600;

/**
 * OrgCelebration — one-shot confetti on org creation success (plan 2.6).
 *
 * Mounted ONLY from OrgCreation's success path (an event handler, not a
 * render), so it fires exactly once per created org — React re-renders can
 * never double-fire it. `recycle={false}` lets the last pieces land, then
 * the timer unmounts the canvas; nothing keeps running behind the dashboard.
 */
export function OrgCelebration() {
  const [isRunning, setIsRunning] = useState(true);

  useEffect(() => {
    const stopTimer = window.setTimeout(() => setIsRunning(false), CELEBRATION_MS);
    return () => window.clearTimeout(stopTimer);
  }, []);

  if (!isRunning) return null;

  return <Confetti recycle={false} numberOfPieces={220} gravity={0.32} />;
}
