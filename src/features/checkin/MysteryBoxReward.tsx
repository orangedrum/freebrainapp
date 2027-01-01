import React, { useState, useEffect } from "react";
import { CheckCircle2, Gift } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";
import { InstallPromptCard } from "@/components/shared/InstallPromptCard";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { BrainAvatar } from "@/components/shared/BrainAvatar";
import { CelebrationConfetti } from "@/hooks/useCelebration";
import { getFreeBrainScore } from "@/lib/scoreManager";
import { ScoreCountUp } from "./ScoreCountUp";
import type { CheckInPerspective } from "./CheckInFlow";

interface MysteryBoxRewardProps {
  mysteryBoxState: "hidden" | "ready" | "revealed";
  pointsEarned: number;
  hasMultiplier: boolean;
  onClose: () => void;
  /** User email — needed for the install prompt (desktop "send to phone") */
  userEmail?: string;
  perspective?: CheckInPerspective;
  /** Score BEFORE this check-in (captured pre-write). When null, derived as
   *  live total − earned. */
  previousScore?: number | null;
  /** User whose total animates (patient in proxy mode, self otherwise) */
  scoreUserId?: string;
  /**
   * True when this reveal came from a submit in THIS session (plan 3.1
   * tap-to-burst): ready prompt → tap → burst → "Add these to my Points"
   * count-up → confetti. False (revealed from a loaded row): the calm
   * static reward screen, no confetti, exactly as before. (The old
   * auto-spin screen was removed — nothing spins; the rattling present
   * bursts straight into the points.)
   */
  freshSubmit?: boolean;
  /** Parent-owned transition: tap on the rattling gift goes straight to
   *  the burst reveal. */
  onStartSpin?: () => void;
}

export const MysteryBoxReward: React.FC<MysteryBoxRewardProps> = ({
  mysteryBoxState,
  pointsEarned,
  hasMultiplier,
  onClose,
  userEmail,
  perspective = "self",
  previousScore = null,
  scoreUserId,
  freshSubmit = false,
  onStartSpin,
}) => {
  const { t } = useTranslation();
  const pwa = usePWAInstall();
  const reduceMotion = useReducedMotion();
  const pfx = perspective === "proxy" ? "proxy." : "";
  const [resolvedStart, setResolvedStart] = useState<number | null>(previousScore);
  // Fresh-submit celebration phases (after reveal): earned → counting → done.
  const [phase, setPhase] = useState<"earned" | "counting" | "done">("earned");

  // Reset the celebration phases whenever a new submit lands on "ready".
  useEffect(() => {
    if (mysteryBoxState === "ready") setPhase("earned");
  }, [mysteryBoxState]);

  // Fallback when no pre-write total was captured (e.g. revealed from a
  // loaded row): the live total already includes today's points.
  useEffect(() => {
    if (mysteryBoxState !== "revealed" || pointsEarned <= 0 || previousScore !== null) return;
    if (!scoreUserId) return;
    let cancelled = false;
    getFreeBrainScore(scoreUserId)
      .then((total) => {
        if (!cancelled) setResolvedStart(Math.max(0, total - pointsEarned));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mysteryBoxState, pointsEarned, previousScore, scoreUserId]);

  useEffect(() => {
    setResolvedStart(previousScore);
  }, [previousScore]);

  const installPrompt = !pwa.isInstalled && (
    <InstallPromptCard
      platform={pwa.platform}
      canInstall={pwa.canInstall}
      isInstalled={pwa.isInstalled}
      onPromptInstall={pwa.promptInstall}
      userEmail={userEmail || ""}
      onDismiss={() => pwa.markInstallShown()}
    />
  );

  // ── Frame 6a: ready — static gift that rattles every second, like it's
  // trying to open itself, until the USER taps it (plan 3.1 follow-up).
  // No ping/glow: it must read as waiting, not already spinning.
  if (mysteryBoxState === "ready") {
    return (
      <div className="h-full flex flex-col items-center justify-center space-y-6 py-20">
        <BrainAvatar state="sleeping" size={144} />
        <button
          type="button"
          onClick={onStartSpin}
          aria-label={t("checkin.tapToSpin", "Tap the gift to see your points")}
          className="relative rounded-full focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 active:scale-95 transition-transform"
        >
          <div className="fb-gift-shake relative h-32 w-32 bg-primary text-primary-foreground rounded-full flex items-center justify-center">
            <Gift className="h-16 w-16" />
          </div>
        </button>
        <h3 className="text-2xl font-heading font-bold text-center max-w-md">
          {t(
            `checkin.${pfx}tapToSpin`,
            "Tap the gift to see how many points you'll earn this session!"
          )}
        </h3>
      </div>
    );
  }

  const pointsCircle = (
    <div className="h-32 w-32 mx-auto bg-primary text-primary-foreground rounded-full flex items-center justify-center shadow-xl shadow-primary/30">
      <span className="text-5xl font-bold">+{pointsEarned}</span>
    </div>
  );

  // ── Frame 6c/7: fresh reveal — the present BURSTS open into the reward:
  // points circle springs in, brain's face turns happy (mood 10). Then
  // "Add these to my Points" counts up; confetti fires once at done.
  if (freshSubmit) {
    const startValue = resolvedStart ?? 0;
    return (
      <div className="h-full flex flex-col items-center justify-center space-y-8 py-10 max-w-md mx-auto">
        {phase === "done" && <CelebrationConfetti />}
        <motion.div
          initial={reduceMotion ? false : { scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 16 }}
          className="flex justify-center"
        >
          <BrainAvatar state="awake" mood={10} size={144} />
        </motion.div>
        <div className="text-center space-y-2">
          <motion.div
            initial={reduceMotion ? false : { scale: 0.3, rotate: -8, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.05 }}
            className="h-32 w-32 mx-auto bg-primary text-primary-foreground rounded-full flex items-center justify-center shadow-xl shadow-primary/30"
          >
            <span className="text-5xl font-bold">+{pointsEarned}</span>
          </motion.div>
          <h3 className="text-3xl font-heading font-bold text-primary pt-2">
            {t("checkin.mysteryBoxTitle", "Reward Unlocked!")}
          </h3>
          <p className="text-xl text-muted-foreground">
            {t("checkin.mysteryBoxResult", { points: pointsEarned, defaultValue: `You earned ${pointsEarned} points!` })}
            {hasMultiplier && t("checkin.multiplierBonus", " (2x Cheer Bonus Applied!)")}
          </p>
          {phase === "earned" && resolvedStart !== null && (
            <p className="text-lg font-semibold text-foreground">
              {t("checkin.totalScore", "Total score")}: {(resolvedStart + pointsEarned).toLocaleString()}
            </p>
          )}
          {phase === "counting" && (
            <p className="text-lg font-semibold text-foreground">
              {t("checkin.totalScore", "Total score")}:{" "}
              <ScoreCountUp
                from={startValue}
                to={startValue + pointsEarned}
                onComplete={() => setPhase("done")}
              />
            </p>
          )}
          {phase === "done" && (
            <p className="text-lg font-semibold text-foreground">
              {t("checkin.totalScore", "Total score")}: {(startValue + pointsEarned).toLocaleString()}
            </p>
          )}
        </div>
        {phase === "earned" ? (
          <Button size="lg" className="h-16 w-full text-xl font-bold mt-8 active:scale-[0.98] transition-transform" onClick={() => setPhase("counting")}>
            {t("checkin.letsGo", "Add these to my Points")}
          </Button>
        ) : (
          <Button size="lg" className="h-16 w-full text-xl font-bold mt-8 active:scale-[0.98] transition-transform" onClick={onClose}>
            {t("checkin.finishCheckin", "Finish Check-in")}
          </Button>
        )}
        {phase === "done" && installPrompt}
      </div>
    );
  }

  // ── Revealed from a loaded row (no fresh submit): calm static screen ──
  return (
    <div className="h-full flex flex-col items-center justify-center space-y-8 py-10 animate-in fade-in zoom-in duration-500 max-w-md mx-auto">
      <div className="text-center space-y-6">
        {pointsEarned > 0 ? (
          <>
            {pointsCircle}
            <div className="space-y-2">
              <h3 className="text-3xl font-heading font-bold text-primary">
                {t("checkin.mysteryBoxTitle", "Reward Unlocked!")}
              </h3>
              <p className="text-xl text-muted-foreground">
                {t("checkin.mysteryBoxResult", { points: pointsEarned, defaultValue: `You earned ${pointsEarned} points!` })}
                {hasMultiplier && t("checkin.multiplierBonus", " (2x Cheer Bonus Applied!)")}
              </p>
              {resolvedStart !== null && (
                <p className="text-lg font-semibold text-foreground">
                  {t("checkin.totalScore", "Total score")}:{" "}
                  <ScoreCountUp from={resolvedStart} to={resolvedStart + pointsEarned} />
                </p>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="h-32 w-32 mx-auto bg-primary/20 text-primary rounded-full flex items-center justify-center">
              <CheckCircle2 className="h-16 w-16" />
            </div>
            <h3 className="text-3xl font-heading font-bold text-primary">{t(`checkin.${pfx}completeTitle`, "Check-in Complete!")}</h3>
            <p className="text-xl text-muted-foreground">{t(`checkin.${pfx}completeDesc`, "Great job logging your status today.")}</p>
          </div>
        )}
      </div>
      <Button size="lg" className="h-16 w-full text-xl font-bold mt-8" onClick={onClose}>
        {t("checkin.finishCheckin", "Finish Check-in")}
      </Button>
      {installPrompt}
    </div>
  );
};
