/**
 * useCelebration — shared one-shot confetti (plan 3.1).
 *
 * `CelebrationConfetti` fires exactly once when mounted by the caller from
 * an event (a step completing, a submit landing) — never from a render
 * path that re-runs. It uses the imperative `canvas-confetti` library:
 * the library creates its own full-viewport canvas at body level (above
 * the check-in sheet), animates, and removes itself — no lifecycle/clip
 * quirks inside transformed sheet ancestors (the old react-confetti
 * canvas rendered invisibly inside the sheet; plan 3.1 follow-up).
 *
 * Reduce-motion users get a gentle burst (fewer pieces, lower velocity)
 * instead of the full celebration. A [FB-DEBUG] verdict logs each firing
 * so "no confetti" reports are diagnosable from one console paste.
 */
import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";

export function CelebrationConfetti({
  numberOfPieces = 220,
}: {
  numberOfPieces?: number;
  gravity?: number;
}) {
  const [reduceMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    console.warn(
      `[FB-DEBUG] CelebrationConfetti fired: reduceMotion=${reduceMotion} pieces=${
        reduceMotion ? Math.min(60, numberOfPieces) : numberOfPieces
      }`
    );
    confetti({
      particleCount: reduceMotion ? Math.min(60, numberOfPieces) : numberOfPieces,
      spread: reduceMotion ? 50 : 80,
      startVelocity: reduceMotion ? 22 : 42,
      gravity: reduceMotion ? 0.5 : 0.9,
      ticks: 220,
      origin: { x: 0.5, y: reduceMotion ? 0.85 : 0.7 },
      zIndex: 9999,
      disableForReducedMotion: false,
    });
  }, [reduceMotion, numberOfPieces]);

  return null;
}
