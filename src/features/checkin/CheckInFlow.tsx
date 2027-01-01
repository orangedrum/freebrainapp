import React, { useState, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { CheckInMovementChoice } from "./CheckInMovementChoice";
import { CheckInCelebrationStep } from "./CheckInCelebrationStep";
import { MysteryBoxReward } from "./MysteryBoxReward";
import { CheckInTimeStep } from "./CheckInTimeStep";
import { CheckInVideoStep } from "./CheckInVideoStep";
import { CheckInSymptomStep } from "./CheckInSymptomStep";
import { CheckInReviewStep } from "./CheckInReviewStep";
import { CheckInActivityLogStep } from "./CheckInActivityLogStep";
import { useCheckInData, type CheckInResult } from "./useCheckInData";
import { getRandomPlaylistVideo } from "@/lib/youtube";
import { useAuth } from "@/contexts/AuthContext";
import { setCheckInProgressGlobal } from "@/hooks/usePWAUpdate";

/**
 * Writes an activity log entry to the `activity_log` Supabase table.
 * Called from both the video-finish path and the manual activity log step.
 * Falls back to localStorage if the insert fails (RLS, dev-bypass, etc.).
 *
 * @param text       — the activity description (e.g. video title or user-typed text)
 * @param ci         — the check-in data instance (for overrideUserId)
 * @param user       — the logged-in user (for brainlover_id / author)
 */
async function logActivityToTable(
  text: string,
  ci: ReturnType<typeof useCheckInData>,
  user: any
) {
  if (!text.trim()) return;
  const freebrainerId = (ci as any)._overrideUserId || user?.id;
  if (!freebrainerId) return;

  try {
    const { supabase, safeSupabaseQuery } = await import("@/lib/supabase");
    const { error } = await safeSupabaseQuery(() =>
      (supabase.from("activity_log") as any).insert({
        freebrainer_id: freebrainerId,
        brainlover_id: user?.id || freebrainerId,
        content: text.trim(),
      })
    );
    if (error) {
      console.warn("[FB-DEBUG] logActivityToTable: insert failed, using localStorage fallback:", error);
      const key = `fb_activity_log_${freebrainerId}`;
      const existing = localStorage.getItem(key);
      const log = existing ? JSON.parse(existing) : [];
      log.unshift({
        id: `fallback_act_${Date.now()}`,
        brainlover_id: user?.id || freebrainerId,
        content: text.trim(),
        created_at: new Date().toISOString(),
      });
      localStorage.setItem(key, JSON.stringify(log.slice(0, 20)));
    }
  } catch (e) {
    console.warn("[FB-DEBUG] logActivityToTable error:", e);
  }
}

export type CheckInPerspective = "self" | "proxy";

export interface CheckInFlowProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete?: (result: any) => void;
  /** Required: the single data instance owned by the parent page */
  checkInData: any;
  /** Optional: multiplier bonus flag */
  hasMultiplier?: boolean;
  /** Allow opening even when already checked in today (Keep Moving card) */
  allowBonusSession?: boolean;
  /**
   * "self" = the FreeBrainer checking in for themselves (default).
   * "proxy" = a BrainLover checking in on behalf of their FreeBrainer.
   * Swaps pronouns: "my" → "their", "I" → "they", etc. via i18n keys.
   */
  perspective?: CheckInPerspective;
}

export const CheckInFlow: React.FC<CheckInFlowProps> = ({
  isOpen,
  onOpenChange,
  onComplete,
  checkInData,
  hasMultiplier = false,
  allowBonusSession = false,
  perspective = "self",
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const ci = checkInData;

  const [checkinStep, setCheckinStep] = useState(0);
  // True only when the reward screen came from a submit in THIS sitting
  // (plan 3.1 tap-to-spin). Reset on every open.
  const [freshSubmit, setFreshSubmit] = useState(false);

  // Was the mystery box ALREADY revealed when this open started? Only then
  // may the sheet auto-close (stale open for an already-checked-in user).
  // After a FRESH submit in this session the celebration must play out and
  // close only via the Finish button — auto-closing on reveal used to skip
  // the entire celebratory ending the instant it appeared.
  const wasRevealedAtOpen = useRef(false);

  // When the sheet opens, jump to step 1 (movement choice).
  // When it closes, reset to step 0 so next open starts fresh.
  // Also flag the PWA update hook so it defers any pending reload.
  //
  // Opening/closing logic runs ONLY on the isOpen transition (prevIsOpen
  // guard): this effect also lists data deps (isFetching etc.), and
  // re-running setCheckinStep(1) on every data change while open caused
  // the "flash of step 1" before the spinner on submit (plan 3.1).
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      wasRevealedAtOpen.current = ci.mysteryBoxState === "revealed";
      setFreshSubmit(false);
      // If the user has ALREADY checked in today, force-close immediately
      // UNLESS this is a bonus session (Keep Moving card).
      // Only close when the mystery box is fully revealed — NOT during
      // the spinning animation (checkinStatus "moved" is set before spin).
      if (!allowBonusSession && !ci.isTestingBypass && !ci.isFetching && ci.hasCheckedInToday && ci.mysteryBoxState === "revealed" && wasRevealedAtOpen.current) {
        console.warn("[FB-DEBUG] CheckInFlow: auto-closing stale open (already revealed at open)");
        onOpenChange(false);
        return;
      }
      // Bonus sessions start fresh; testing/preview mode does too, so the
      // platform admin can run the full flow repeatedly (plan 3.1).
      if (allowBonusSession || ci.isTestingBypass) {
        ci.setMysteryBoxState("hidden");
        ci.setPointsEarned(0);
      }
      // Settings may have changed since this hook instance last loaded
      // (wellness params now save instantly on toggle — plan 3.1 follow-up).
      ci.refreshWellnessParams?.();
      setCheckinStep(1);
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      setCheckinStep(0);
      setCheckInProgressGlobal(false);
    }
  }, [isOpen, ci.isFetching, ci.hasCheckedInToday, ci.mysteryBoxState]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stale-open auto-close once data finishes loading while open (the
  // opening transition above may have run before the fetch settled).
  useEffect(() => {
    if (
      isOpen &&
      !allowBonusSession &&
      !ci.isTestingBypass &&
      !ci.isFetching &&
      ci.hasCheckedInToday &&
      ci.mysteryBoxState !== "hidden" &&
      wasRevealedAtOpen.current
    ) {
      console.warn("[FB-DEBUG] CheckInFlow: auto-closing stale open (already revealed at open)");
      onOpenChange(false);
    }
  }, [isOpen, allowBonusSession, ci.isTestingBypass, ci.isFetching, ci.hasCheckedInToday, ci.mysteryBoxState, onOpenChange]);

  // Direction-aware step transitions (plan 3.1): forward steps enter from
  // the right, back steps from the left. Numeric step values already
  // encode flow order (1 < 1.5 < 2 < 2.5 < 2.75 < 3 < 4).
  const prevStepRef = useRef(0);
  const [direction, setDirection] = useState(1);
  useEffect(() => {
    if (checkinStep !== prevStepRef.current) {
      setDirection(checkinStep > prevStepRef.current ? 1 : -1);
      prevStepRef.current = checkinStep;
    }
  }, [checkinStep]);

  const reduceMotion = useReducedMotion();
  const stepVariants = {
    enter: (dir: number) =>
      reduceMotion ? { opacity: 0, x: 0 } : { opacity: 0, x: dir * 48 },
    center: { opacity: 1, x: 0 },
    exit: (dir: number) =>
      reduceMotion ? { opacity: 0, x: 0 } : { opacity: 0, x: dir * -48 },
  };

  // Block PWA updates only during video playback (step 2) — the one step
  // where a reload would actually interrupt the user's activity.
  useEffect(() => {
    if (isOpen && checkinStep === 2) {
      setCheckInProgressGlobal(true);
    } else if (isOpen && checkinStep !== 2) {
      setCheckInProgressGlobal(false);
    }
  }, [isOpen, checkinStep]);

  const handleSwapVideo = useCallback(
    async (maxDurationSeconds?: number) => {
      // If no explicit duration passed, fall back to the user's selected time.
      // This ensures swaps from the video step still respect the time budget.
      const effectiveMax = maxDurationSeconds ?? (ci.selectedMinutes ? ci.selectedMinutes * 60 : undefined);
      try {
        const currentId = ci.suggestedVideo?.id;
        const nextVid = await getRandomPlaylistVideo(currentId, undefined, effectiveMax);
        ci.setSuggestedVideo(nextVid);
      } catch {
        // Fallback video so the flow never gets stuck
        ci.setSuggestedVideo({
          id: "TOA1ntG7DSc",
          title: "Daily Brain Movement Therapy",
          description: "Guided movement session from your playlist.",
          thumbnail: "",
          embedUrl: "https://www.youtube.com/embed/TOA1ntG7DSc?autoplay=1&rel=0",
          durationSeconds: 600,
          isVertical: false,
        });
      }
    },
    [ci]
  );

  // Safety net: when the flow opens and we're about to show the time step
  // or video step, ensure a video is loaded. If not, fetch one immediately.
  // Guard with a ref to prevent re-fetching when the effect re-runs due to
  // ci object identity changes (which happen on every state update).
  // Also skip if the user has already checked in — no need to fetch a video.
  // UNLESS this is a bonus session (Keep Moving card).
  const videoFetchRef = useRef(false);
  useEffect(() => {
    if (!isOpen) return;
    if (checkinStep === 0) return; // not started yet
    if (ci.hasCheckedInToday && !allowBonusSession) return; // already checked in, no video needed
    if (ci.suggestedVideo?.id) return; // already have a video
    if (videoFetchRef.current) return; // already fetching
    videoFetchRef.current = true;
    handleSwapVideo();
  }, [isOpen, checkinStep, ci.suggestedVideo?.id, ci.hasCheckedInToday, allowBonusSession]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const result = await ci.submitCheckIn(hasMultiplier);
    if (result) {
      setFreshSubmit(true);
      if (onComplete) onComplete(result);
    }
  };

  const pfx = perspective === "proxy" ? "proxy." : "";
  const stepTitle = () => {
    if (checkinStep === 1) return t(`checkin.${pfx}stepFeelUpTo`, "What do you feel up to today?");
    if (checkinStep === 1.5) return t(`checkin.${pfx}stepTime`, "How much time do you have?");
    if (checkinStep === 2) return t(`checkin.${pfx}stepMovement`, "Free Your Brain");
    if (checkinStep === 2.5) return t(`checkin.${pfx}logActivityTitle`, "Log an Activity");
    if (checkinStep === 3) return t(`checkin.${pfx}stepTrackSymptoms`, "How are you feeling today?");
    if (checkinStep === 4) return t(`checkin.${pfx}stepReviewNotes`, "Review & Notes");
    return "";
  };

  return (
      <Sheet
        open={isOpen}
        onOpenChange={(open) => {
          // Prevent accidental sheet dismissal during video playback step
          if (!open && checkinStep === 2) return;
          // Allow the user to dismiss the modal at any other step.
          // The parent (Overview) tracks a "dismissed this session" flag
          // to prevent the modal from auto-reopening after manual close.
          onOpenChange(open);
        }}
    >
      <SheetContent
        side="right"
        className="h-full w-full sm:max-w-none overflow-y-auto p-0 [&>button:last-child]:hidden"
      >
        {/* Big close ✕ top-left (plan 3.1) — hidden during video playback
            and the reward screens, where accidental exits are blocked.
            The primitive's own close button is hidden via the class above. */}
        {ci.mysteryBoxState === "hidden" && checkinStep !== 2 && (
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t("common.close", "Close")}
            className="absolute left-4 top-4 z-20 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground shadow-sm transition-transform active:scale-95"
          >
            <X className="h-6 w-6" />
          </button>
        )}
        <div className="px-4 sm:px-6">
        {ci.mysteryBoxState === "hidden" ? (
          <>
            <SheetHeader className="pb-6 pt-2 px-12">
              <SheetTitle className="text-2xl text-center">
                <motion.span
                  key={checkinStep}
                  initial={{ opacity: reduceMotion ? 1 : 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2 }}
                  className="block"
                >
                  {stepTitle()}
                </motion.span>
              </SheetTitle>
              {checkinStep === 1 && (
                <SheetDescription className="text-center text-base mt-2">
                  {t(`checkin.${pfx}forgivingStreak`, "Every entry counts toward your health journey.")}
                </SheetDescription>
              )}
            </SheetHeader>

            <div className="pb-8">
              <AnimatePresence mode="wait" custom={direction} initial={false}>
                <motion.div
                  key={checkinStep}
                  custom={direction}
                  variants={stepVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.22, ease: "easeOut" }}
                >
              {/* Step 1: Movement choice */}
              {checkinStep === 1 && (
                <CheckInMovementChoice
                  checkinStep={1}
                  setCheckinStep={setCheckinStep}
                  setCheckinStatus={ci.setCheckinStatus}
                  suggestedVideo={ci.suggestedVideo}
                  onSwapVideo={handleSwapVideo}
                  setVideoChoice={ci.setVideoChoice}
                  perspective={perspective}
                />
              )}

              {/* Step 1.5: Time selection (only for "Free My Brain") */}
              {checkinStep === 1.5 && (
                <CheckInTimeStep
                  suggestedVideo={ci.suggestedVideo}
                  onSwapVideo={handleSwapVideo}
                  onSelectOwn={() => {
                    ci.setVideoChoice("own");
                    setCheckinStep(2.5);
                  }}
                  onSelectTime={(minutes) => {
                    ci.setVideoChoice("followed");
                    ci.setSelectedMinutes(minutes);
                    setCheckinStep(2);
                  }}
                  onBack={() => setCheckinStep(1)}
                />
              )}

              {/* Step 2: Video playback */}
              {checkinStep === 2 && (
                <CheckInVideoStep
                  suggestedVideo={ci.suggestedVideo}
                  onSwapVideo={handleSwapVideo}
                  onFinish={() => {
                    // Auto-log the video they did — write to activity_log + skip manual log step
                    const videoTitle = ci.suggestedVideo?.title || "Guided movement video";
                    ci.setNotes(videoTitle);
                    // Write to activity_log so it appears in the timeline
                    logActivityToTable(videoTitle, ci, user);
                    window.dispatchEvent(new CustomEvent("fb-activity-logged", { detail: { text: videoTitle } }));
                    // Move path: mid-flow celebration before symptoms (plan 3.1 Frame 5)
                    setCheckinStep(2.75);
                  }}
                  onAbort={() => {
                    ci.setVideoChoice(null);
                    setCheckinStep(1);
                  }}
                  onBackToSwap={() => {
                    setCheckinStep(1.5);
                  }}
                  onExitImmersive={() => {
                    // Only close immersive overlay — do NOT change the check-in step.
                    // The user stays on the video step and can continue from there.
                  }}
                  perspective={perspective}
                />
              )}

              {/* Step 2.5: Log an Activity (only when user moved) */}
              {checkinStep === 2.5 && (
                <CheckInActivityLogStep
                  initialNotes={ci.notes}
                  onContinue={(activityText) => {
                    // Save activity text as notes so it appears in the review summary
                    ci.setNotes(activityText);
                    // Write to activity_log table so it shows in the timeline
                    logActivityToTable(activityText, ci, user);
                    // Dispatch event so timeline/log updates live
                    window.dispatchEvent(new CustomEvent("fb-activity-logged", { detail: { text: activityText } }));
                    // Move path (own movement): mid-flow celebration (plan 3.1)
                    setCheckinStep(2.75);
                  }}
                  onBack={() => setCheckinStep(ci.videoChoice === "own" ? 1.5 : 2)}
                  perspective={perspective}
                />
              )}

              {/* Step 2.75: Mid-flow celebration (Move path only, plan 3.1 Frame 5) */}
              {checkinStep === 2.75 && (
                <CheckInCelebrationStep
                  onContinue={() => setCheckinStep(3)}
                  perspective={perspective}
                />
              )}

              {/* Step 3: Symptoms */}
              {checkinStep === 3 && (
                <CheckInSymptomStep
                  userSymptoms={ci.userSymptoms}
                  symptomLevels={ci.symptomLevels}
                  setSymptomLevels={ci.setSymptomLevels}
                  checkinStatus={ci.checkinStatus}
                  deviceTrackedSymptoms={ci.deviceMetrics || []}
                  onCustomizeSymptoms={() => {
                    onOpenChange(false);
                    navigate("/profile#wellness-parameters");
                  }}
                  onBack={() => setCheckinStep(ci.videoChoice === "own" ? 2.5 : ci.checkinStatus === "moved" ? 2.75 : 1)}
                  onContinue={() => setCheckinStep(4)}
                />
              )}

              {/* Step 4: Review & Notes */}
              {checkinStep === 4 && (
                <CheckInReviewStep
                  checkinStatus={ci.checkinStatus}
                  videoChoice={ci.videoChoice}
                  videoTitle={ci.suggestedVideo?.title ?? null}
                  userId={(ci as any)._overrideUserId || user?.id}
                  currentMovementMinutes={
                    ci.selectedMinutes ?? (ci.checkinStatus === "moved" ? 20 : 0)
                  }
                  userSymptoms={ci.userSymptoms}
                  symptomLevels={ci.symptomLevels}
                  isLoading={ci.isLoading}
                  onBack={() => setCheckinStep(3)}
                  onSubmit={handleSubmit}
                  perspective={perspective}
                />
              )}
                </motion.div>
              </AnimatePresence>
            </div>
          </>
        ) : (
          <MysteryBoxReward
            mysteryBoxState={ci.mysteryBoxState}
            pointsEarned={ci.pointsEarned}
            hasMultiplier={hasMultiplier}
            onClose={() => onOpenChange(false)}
            userEmail={user?.email}
            perspective={perspective}
            previousScore={ci.prevScore ?? null}
            scoreUserId={(ci as any)._overrideUserId || user?.id}
            freshSubmit={freshSubmit}
            onStartSpin={() => ci.setMysteryBoxState("revealed")}
          />
        )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
