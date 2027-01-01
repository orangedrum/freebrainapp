import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase, safeSupabaseQuery } from "@/lib/supabase";
import { getRandomPlaylistVideo } from "@/lib/youtube";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";
import {
  getWellnessParams,
  getSymptomEntryForDate,
  saveSymptomEntry,
  getDeviceMetrics,
  isDeviceConnected,
  validateSymptomStorage,
  type DeviceMetric,
} from "@/lib/symptomStorage";
import { markDevCheckIn, getDevCheckInToday, clearDevCheckIn, isDevBypassUser, isDevBypassMode } from "@/lib/devBypass";
import { getDevCheckInHistory } from "@/lib/devCheckInHistory";
import { summarizeCheckIns } from "@/lib/checkinStats";
import { ensureManagedCheckin, POINTS_PER_CHECKIN } from "@/lib/checkinMirror";
import { addFreeBrainPoints, getFreeBrainScore } from "@/lib/scoreManager";
import { postToWall } from "@/lib/postToWall";

export type CheckinStatus = "moved" | "rest_day" | "flare_up" | null;

export interface CheckInResult {
  status: CheckinStatus;
  pointsEarned: number;
  notes: string;
  symptomLevels: Record<string, number>;
}

export interface CheckInState {
  isLoading: boolean;
  isFetching: boolean;
  checkinStatus: CheckinStatus;
  videoChoice: "followed" | "own" | "both" | null;
  suggestedVideo: any;
  notes: string;
  hasCheckedInToday: boolean;
  streak: number;
  stats: { moved: number; rest: number; flare: number };
  pastJournals: { date: string; note: string }[];
  userSymptoms: string[];
  symptomLevels: Record<string, number>;
  userTeam: any;
  smartwatchDetected: boolean;
  pointsEarned: number;
  mysteryBoxState: "hidden" | "ready" | "revealed";
  today: string;
}

// ── Default wellness parameters (Tier 1: localStorage only) ──
// These are general wellness goals, NOT clinical symptoms.
// Used as fallback when no params are saved in localStorage.
const DEFAULT_WELLNESS_PARAMS = ["general wellness"];

export function useCheckInData(opts?: { overrideUserId?: string; overrideEmail?: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user, isTestingMode } = useAuth();

  // ── Override support: BrainLover checking in on behalf of a FreeBrainer ──
  // When overrideUserId is provided, all check-in reads/writes target that
  // user instead of the logged-in BrainLover. The BrainLover's own auth
  // session is still used for RLS — the override only changes the user_id
  // written to daily_checkins and the profile score.
  const overrideUserId = opts?.overrideUserId;
  const overrideEmail = opts?.overrideEmail;
  const effectiveUserId = overrideUserId || user?.id;
  const effectiveEmail = overrideEmail || user?.email;

  // ── Reactive "today" — recomputed on every render ──
  // This ensures that if the app stays open past midnight,
  // the date string updates and triggers a re-fetch.
  const [today, setToday] = useState(() => format(new Date(), "yyyy-MM-dd"));

  // ── Midnight crossover detector ──
  // Checks every 60 seconds if the date has changed.
  // Also listens for `visibilitychange` (PWA returning to foreground).
  useEffect(() => {
    const checkDate = () => {
      const newToday = format(new Date(), "yyyy-MM-dd");
      setToday((prev) => (prev !== newToday ? newToday : prev));
    };
    // Poll every 60s (lightweight)
    const interval = setInterval(checkDate, 60_000);
    // Re-check when tab becomes visible again (PWA foreground)
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, []);

  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);

  const [checkinStatus, setCheckinStatus] = useState<CheckinStatus>(null);
  const [videoChoice, setVideoChoice] = useState<"followed" | "own" | "both" | null>(null);
  const [suggestedVideo, setSuggestedVideo] = useState<any>(null);
  // ── Selected movement time (minutes) — persists across check-in steps ──
  // Stored here so the video step can pass it as maxDurationSeconds when
  // the user swaps videos, ensuring replacements stay within the time budget.
  const [selectedMinutes, setSelectedMinutes] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [hasCheckedInToday, setHasCheckedInToday] = useState(false);

  const [streak, setStreak] = useState(0);
  const [stats, setStats] = useState({ moved: 0, rest: 0, flare: 0 });
  const [pastJournals, setPastJournals] = useState<{ date: string; note: string }[]>([]);

  const [userSymptoms, setUserSymptoms] = useState<string[]>([]);
  const [symptomLevels, setSymptomLevels] = useState<Record<string, number>>({});
  const [userTeam, setUserTeam] = useState<any>(null);

  const [mysteryBoxState, setMysteryBoxState] = useState<"hidden" | "ready" | "revealed">("hidden");
  // Score BEFORE the latest submit — drives the celebratory before→after
  // count-up. Captured pre-write; null when unknown (e.g. revealed from a
  // loaded row, where the fallback derives it as total − earned).
  const [prevScore, setPrevScore] = useState<number | null>(null);
  const [pointsEarned, setPointsEarned] = useState(0);
  const [smartwatchDetected, setSmartwatchDetected] = useState(false);
  const [deviceMetrics, setDeviceMetrics] = useState<DeviceMetric[]>([]);

  // ── Admin testing mode guard ──
  // When an admin with a real session role-switches, we must NOT query
  // Supabase for check-in status (it would find no check-in and loop the
  // modal open/close cycle forever). The mock client handles dev-bypass.
  // Dev-bypass applies when the effective user ID is a dev-patient or dev-user-id
  const isTestingBypass = isTestingMode || isDevBypassUser(effectiveUserId);

  // ── Stable refs for values used inside fetchTodayCheckIn ──
  // These let us read the latest state WITHOUT adding them to the
  // callback's dependency array (which would recreate the callback
  // on every state change and re-trigger the fetch effect).
  const hasCheckedInTodayRef = useRef(hasCheckedInToday);
  hasCheckedInTodayRef.current = hasCheckedInToday;
  const suggestedVideoRef = useRef(suggestedVideo);
  suggestedVideoRef.current = suggestedVideo;

  const fetchTodayCheckIn = useCallback(async () => {
    if (!effectiveUserId) return;
    // Admin testing mode: skip Supabase, simulate locally
    if (isTestingBypass) {
      // When overriding (BrainLover checking in a dev-patient), read the
      // patient-specific mock key, not the admin's own key.
      const checkedInToday = overrideUserId
        ? !!localStorage.getItem(`fb_mock_checkin_${overrideUserId}_${today}`)
        : getDevCheckInToday();
      // Streak / tallies / journals come from the SAME summary function the
      // production path uses, fed by the preview history — a hard-coded
      // `streak = 1` made step 3.3's streak card impossible to validate.
      const history = getDevCheckInHistory(effectiveUserId);
      const summary = summarizeCheckIns(history);
      const todayRow = history.find((row: any) => row.checkin_date === today);
      const rowStatus = todayRow?.checkin_status;
      setUserTeam(null);
      setHasCheckedInToday(checkedInToday);
      setCheckinStatus(
        checkedInToday
          ? rowStatus === "rest_day" || rowStatus === "flare_up"
            ? rowStatus
            : "moved"
          : null
      );
      setNotes("");
      setStreak(summary.streak);
      setStats(summary.stats);
      setPastJournals(summary.journals.slice(0, 5));
      if (checkedInToday) {
        setMysteryBoxState("revealed");
        setPointsEarned(todayRow?.points_earned ?? 50);
      } else {
        setMysteryBoxState("hidden");
        setPointsEarned(0);
      }
      const params = getWellnessParams(effectiveUserId);
      const effectiveParams = params.length > 0 ? params : DEFAULT_WELLNESS_PARAMS;
      setUserSymptoms(effectiveParams);
      const todayEntry = getSymptomEntryForDate(effectiveUserId, today);
      if (todayEntry) {
        setSymptomLevels(todayEntry.symptomLevels);
      } else {
        const initial: Record<string, number> = {};
        effectiveParams.forEach((s) => (initial[s] = 0));
        setSymptomLevels(initial);
      }
      setIsFetching(false);
      return;
    }
    try {
      const { data: tm } = await safeSupabaseQuery<any>(() =>
        (supabase.from("team_members") as any)
          .select("team_id, teams(*)")
          .eq("user_id", user.id)
          .maybeSingle()
      );
      if (tm && tm.teams) setUserTeam(tm.teams);
      else setUserTeam(null);
    } catch {
      setUserTeam(null);
    }

    // ── Tier 1: Read symptoms from localStorage (HIPAA-compliant) ──
    // Raw symptom data NEVER touches Supabase. Wellness params and
    // symptom levels are stored device-only via symptomStorage.ts.
    validateSymptomStorage(effectiveUserId);

    // (DEFAULT_WELLNESS_PARAMS is now module-scoped — see above)

    // Read wellness params from localStorage (Tier 1)
    const params = getWellnessParams(effectiveUserId);
    const effectiveParams = params.length > 0 ? params : DEFAULT_WELLNESS_PARAMS;
    setUserSymptoms(effectiveParams);

    // Read today's symptom entry from localStorage (if exists)
    const todayEntry = getSymptomEntryForDate(effectiveUserId, today);
    if (todayEntry) {
      setSymptomLevels(todayEntry.symptomLevels);
    } else {
      // Initialize all params to 0
      const initial: Record<string, number> = {};
      effectiveParams.forEach((s) => (initial[s] = 0));
      setSymptomLevels(initial);
    }

    // Read device metrics from localStorage (Tier 1)
    const metrics = getDeviceMetrics(effectiveUserId);
    setDeviceMetrics(metrics);
    if (isDeviceConnected(effectiveUserId)) {
      setSmartwatchDetected(true);
    }

    // Fetch all check-ins
    const { data: allCheckins } = await (supabase.from("daily_checkins") as any)
      .select("*")
      .eq("user_id", effectiveUserId)
      .order("checkin_date", { ascending: false });

    if (allCheckins?.length > 0) {
      // Streak, tallies and journals — one shared definition with the
      // dev-bypass branch (src/lib/checkinStats.ts).
      const summary = summarizeCheckIns(allCheckins);
      setStreak(summary.streak);
      setStats(summary.stats);
      setPastJournals(summary.journals.slice(0, 5));

      // Today's check-in — match by checkin_date ONLY (not created_at).
      // The old code used created_at as a fallback, which caused yesterday's
      // late-night check-in to appear as "today" the next morning.
      const todayStr = format(new Date(), "yyyy-MM-dd");
      const todayCheckin = allCheckins.find((c: any) => c.checkin_date === todayStr);

      if (todayCheckin) {
        setHasCheckedInToday(true);
        setCheckinStatus(todayCheckin.checkin_status || (todayCheckin.moved ? "moved" : null));
        setNotes(todayCheckin.notes || "");
        // A loaded row has no known "before" total — clear any stale
        // prevScore so the celebration falls back to total − earned.
        setPrevScore(null);
        if (todayCheckin.points_earned) {
          setPointsEarned(todayCheckin.points_earned);
          setMysteryBoxState("revealed");
        }
      } else {
        setHasCheckedInToday(false);
        setCheckinStatus(null);
        setNotes("");
        setMysteryBoxState("hidden");
        setPointsEarned(0);
        setPrevScore(null);
      }
    } else {
      setHasCheckedInToday(false);
      setCheckinStatus(null);
      setNotes("");
    }

    // Only fetch a video if the user hasn't checked in yet AND we don't
    // already have one. NOTE: Video fetching is now handled by CheckInFlow's
    // own effect, NOT here — doing it here caused re-render loops because
    // setSuggestedVideo → recreated fetchTodayCheckIn → re-ran the effect.
    // We intentionally do NOT call getRandomPlaylistVideo here.

    setIsFetching(false);
  }, [effectiveUserId, today, isTestingMode, isTestingBypass]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!effectiveUserId) return;

    // ── Smartwatch detection placeholder ──
    // Always returns false for now. Future: integrate Web Device API,
    // Apple HealthKit Web, or Google Fit API to detect real device activity.
    // This replaces the old Math.random() > 0.5 random detection.
    const detectSmartwatchActivity = (): boolean => {
      // Placeholder for future device API integration
      return false;
    };
    setSmartwatchDetected(detectSmartwatchActivity());

    const handleTeamUpdate = (e: any) => {
      if (e.detail) setUserTeam(e.detail);
    };
    window.addEventListener("team_updated", handleTeamUpdate);

    fetchTodayCheckIn();

    return () => window.removeEventListener("team_updated", handleTeamUpdate);
  }, [effectiveUserId, today, isTestingMode, fetchTodayCheckIn]); // eslint-disable-line react-hooks/exhaustive-deps

  // Submit check-in to database
  const submitCheckIn = useCallback(
    async (hasMultiplier = false): Promise<CheckInResult | null> => {
      if (!effectiveUserId || !checkinStatus) return null;

      setIsLoading(true);
      try {
        let earned = 0;
        if (checkinStatus === "moved" || checkinStatus === "rest_day") {
          earned = 10 + Math.floor(Math.random() * 96) + 5;
          if (hasMultiplier) earned *= 2;
        }

        // ── Tier 1: Save symptom levels to localStorage (HIPAA) ──
        if (effectiveUserId && Object.keys(symptomLevels).length > 0) {
          saveSymptomEntry(effectiveUserId, {
            date: today,
            symptomLevels,
            notes: notes || undefined,
            createdAt: new Date().toISOString(),
          });
        }

        // ── Testing mode (admin with real session): skip Supabase, simulate locally ──
        if (isTestingBypass) {
          console.warn("[FB-DEBUG] Testing mode — skipping Supabase check-in insert (mock user)");
          // ── Write to the correct localStorage key ──
          // For override (BrainLover proxy), write to the patient-specific key
          // so useBrainLoverData.loadPatientCheckIn picks it up.
          // For self (admin as FreeBrainer), use the admin's own key.
          const todayLocal = format(new Date(), "yyyy-MM-dd");
          if (overrideUserId) {
            localStorage.setItem(
              `fb_mock_checkin_${overrideUserId}_${todayLocal}`,
              JSON.stringify({
                moved: true,
                checkin_status: checkinStatus,
                duration_minutes: selectedMinutes ?? 0,
                movement_type: checkinStatus === "moved"
                  ? (videoChoice === "followed" ? "Guided Video" : videoChoice === "own" ? "Own Movement" : "Mixed")
                  : "Rest Day",
                checkin_date: todayLocal,
                notes: notes || "",
                points_earned: earned,
              })
            );
          } else {
            markDevCheckIn(); // ← persist to admin's own localStorage key
          }

          // ── Mirror the production side effects (AGENTS.md §4: one code
          // path — the preview must exercise the same score + Wall logic, or
          // step 3.3's score cards read 0 in every validation) ──
          if (isDevBypassMode()) {
            // A `daily_checkins` row so table readers (Overview after a
            // reload, streak/ratio stats) agree with the localStorage flag.
            const tier1MovementType =
              checkinStatus === "moved"
                ? videoChoice === "followed"
                  ? "Guided Video"
                  : videoChoice === "own"
                    ? "Own Movement"
                    : "Mixed"
                : checkinStatus === "rest_day"
                  ? "Rest Day"
                  : "Flare-Up";
            await supabase
              .from("daily_checkins")
              .upsert(
                {
                  user_id: effectiveUserId,
                  checkin_date: todayLocal,
                  moved: checkinStatus === "moved",
                  checkin_status: checkinStatus,
                  duration_minutes: checkinStatus === "moved" ? selectedMinutes ?? 0 : 0,
                  movement_type: tier1MovementType,
                  notes: notes || "",
                  points_earned: earned,
                },
                { onConflict: "user_id,checkin_date" }
              );

            // Pro mirror — SAME as the production path below (AGENTS.md §1
            // one code path): the landing badge reads managed_checkins, so
            // a preview flow check-in must land there too, or validating
            // the flow in preview teaches a divergence production fixed.
            // Fire-and-forget: best-effort cosmetic mirror, never blocks.
            if (overrideUserId) {
              ensureManagedCheckin({
                residentId: effectiveUserId,
                checkinDate: todayLocal,
                checkinStatus: checkinStatus || "moved",
                checkedBy: user?.id || effectiveUserId,
                movementType: tier1MovementType,
              })
                .then((managedInserted) => {
                  if (managedInserted && user?.id) {
                    addFreeBrainPoints(user.id, POINTS_PER_CHECKIN).catch((e) =>
                      console.warn("[FB-DEBUG] Staff credit after preview flow mirror failed:", e)
                    );
                  }
                })
                .catch((e) =>
                  console.warn("[FB-DEBUG] Preview flow managed mirror failed:", e)
                );
            }
          }

          if (earned > 0 && effectiveUserId) {
            try {
              setPrevScore(await getFreeBrainScore(effectiveUserId));
            } catch {
              setPrevScore(null);
            }
            addFreeBrainPoints(effectiveUserId, earned).catch((e) =>
              console.warn("[FB-DEBUG] Score increment after check-in failed:", e)
            );

            const statusEmoji =
              checkinStatus === "moved" ? "✅" : checkinStatus === "rest_day" ? "😌" : "💪";
            const statusLabel =
              checkinStatus === "moved"
                ? "I Moved Today"
                : checkinStatus === "rest_day"
                  ? overrideUserId
                    ? "Rested Their Brain"
                    : "Rested My Brain"
                  : overrideUserId
                    ? "Tested Their Brain"
                    : "Tested My Brain";
            const userName = effectiveEmail?.split("@")[0] || "FreeBrainer";
            postToWall({
              userId: effectiveUserId,
              postedById: user?.id || effectiveUserId,
              authorName: userName,
              type: "checkin",
              content: `${statusEmoji} ${userName} ${statusLabel.toLowerCase()} today! +${earned} pts`,
            }).catch((e) => console.warn("[FB-DEBUG] postToWall check-in failed:", e));
          }

          setHasCheckedInToday(true);
          if (earned > 0) {
            setPointsEarned(earned);
            // Tap-to-spin (plan 3.1): land on the ready prompt; the user
            // taps the gift to start the spin (MysteryBoxReward).
            setMysteryBoxState("ready");
          } else {
            toast({ title: t("checkin.savedTitle", "Check-in saved!"), description: t("checkin.savedDesc", "Recorded successfully.") });
            setMysteryBoxState("ready");
          }
          return { status: checkinStatus, pointsEarned: earned, notes, symptomLevels };
        }

        // ── Tier 2: Only non-sensitive data goes to Supabase ──
        const checkinData: any = {
          moved: checkinStatus === "moved",
          checkin_status: checkinStatus,
          notes,
          points_earned: earned,
          duration_minutes: checkinStatus === "moved" ? (selectedMinutes ?? 0) : 0,
          movement_type: checkinStatus === "moved"
            ? (videoChoice === "followed" ? "Guided Video" : videoChoice === "own" ? "Own Movement" : "Mixed")
            : checkinStatus === "rest_day" ? "Rest Day" : "Flare-Up",
        };

        // The BrainLover's own auth session is used for RLS — the override only
        // changes the user_id written to daily_checkins. `writeUserId` may be
        // healed from a stale id by the self-heal below.
        let writeUserId = effectiveUserId;
        const attemptCheckInWrite = async (targetUserId: string) => {
          if (hasCheckedInToday) {
            const { error } = await (supabase.from("daily_checkins") as any)
              .update(checkinData)
              .eq("user_id", targetUserId)
              .eq("checkin_date", today);
            return error;
          }
          const { error } = await (supabase.from("daily_checkins") as any)
            .insert({ user_id: targetUserId, checkin_date: today, ...checkinData });
          return error;
        };

        let writeError: any = await attemptCheckInWrite(writeUserId);

        // ── Self-heal for invited BrainLovers ──
        // An invited BL whose caregiver_links row is missing (pre-verification
        // invite era) or points at a recreated sub-account gets the proxy write
        // rejected here ("row-level security" / "does not exist"). Repair the
        // link from the invite context (single source of truth), clean up ghost
        // links, and retry once before surfacing the error.
        if (writeError && overrideUserId && user?.id && !isTestingBypass) {
          try {
            const { ensureInvitedCaregiverLink } = await import("@/lib/brainloverInvites");
            const ensured = await ensureInvitedCaregiverLink(user.id);
            if (ensured) {
              if (ensured.patientId !== writeUserId) {
                await (supabase.from("caregiver_links") as any)
                  .delete()
                  .eq("caregiver_id", user.id)
                  .eq("patient_id", writeUserId);
              }
              writeUserId = ensured.patientId;
            } else if (writeError?.message?.includes("does not exist")) {
              // Truly orphaned patient identity — stop surfacing it so the
              // dashboard reloads without the ghost.
              await (supabase.from("caregiver_links") as any)
                .delete()
                .eq("caregiver_id", user.id)
                .eq("patient_id", writeUserId);
            }
          } catch (e) {
            console.warn("[FB-DEBUG] Check-in self-heal error (non-fatal):", e);
          }
          writeError = await attemptCheckInWrite(writeUserId);
        }
        if (writeError) throw writeError;
        setHasCheckedInToday(true);

        // ── Pro mirror: landing badges/leaderboard read managed_checkins ──
        // This flow writes daily_checkins only, so a resident checked in
        // here showed unchecked on /pro/account. Best-effort ensure of the
        // managed row (proxy only — a self check-in can never target a
        // hosted resident; skips non-hosted residents and pre-existing
        // rows); a NEW row credits the recorder exactly once per
        // resident-day, matching recordCheckIn's credit — the landing's
        // later re-record finds the row and never double-credits.
        // Deliberately NOT awaited: the mirror is best-effort cosmetics
        // (3 round-trips) and must never delay the Wall post or the
        // mystery-box celebration on a slow network.
        if (overrideUserId) {
          ensureManagedCheckin({
            residentId: writeUserId,
            checkinDate: today,
            checkinStatus: checkinStatus || "moved",
            checkedBy: user?.id || writeUserId,
            movementType: checkinData.movement_type,
          })
            .then((managedInserted) => {
              if (managedInserted && user?.id) {
                addFreeBrainPoints(user.id, POINTS_PER_CHECKIN).catch((e) =>
                  console.warn("[FB-DEBUG] Staff credit after flow mirror failed:", e)
                );
              }
            })
            .catch((e) => console.warn("[FB-DEBUG] Flow managed mirror failed:", e));
        }

        // ── Also write the notes/activity to activity_log ──
        // This ensures the check-in activity shows up in the timeline,
        // not just in the daily_checkins notes field.
        if (notes && notes.trim()) {
          try {
            const { error: logErr } = await safeSupabaseQuery(() =>
              (supabase.from("activity_log") as any).insert({
                freebrainer_id: writeUserId,
                brainlover_id: user?.id || writeUserId,
                content: notes.trim(),
              })
            );
            if (logErr) {
              console.warn("[FB-DEBUG] submitCheckIn: activity_log insert failed (non-fatal):", logErr);
            }
          } catch (e) {
            console.warn("[FB-DEBUG] submitCheckIn: activity_log insert error (non-fatal):", e);
          }
        }

        // ── Increment score + post to Wall ──
        // Points earned from the check-in are added to the running total
        // so the leaderboard reflects movement activity.
        // For managed sub-accounts (no profiles row), addFreeBrainPoints
        // silently affects 0 rows — that's OK, the check-in itself still
        // succeeds and the score is tracked in daily_checkins.points_earned.
        if (earned > 0 && writeUserId) {
          // Capture the pre-write total for the before→after celebration.
          // Awaited BEFORE the increment so the read can't race the write.
          try {
            setPrevScore(await getFreeBrainScore(writeUserId));
          } catch {
            setPrevScore(null);
          }
          addFreeBrainPoints(writeUserId, earned).catch((e) =>
            console.warn("[FB-DEBUG] Score increment after check-in failed:", e)
          );

          // ── Post check-in activity to the Wall ──
          const statusEmoji = checkinStatus === "moved" ? "✅" : checkinStatus === "rest_day" ? "😌" : "💪";
          const statusLabel = checkinStatus === "moved"
            ? (overrideUserId ? "I Moved Today" : "I Moved Today")
            : checkinStatus === "rest_day"
              ? (overrideUserId ? "Rested Their Brain" : "Rested My Brain")
              : (overrideUserId ? "Tested Their Brain" : "Tested My Brain");
          const userName = effectiveEmail?.split("@")[0] || "FreeBrainer";
          postToWall({
            userId: writeUserId,
            postedById: user?.id || writeUserId,
            authorName: userName,
            type: "checkin",
            content: `${statusEmoji} ${userName} ${statusLabel.toLowerCase()} today! +${earned} pts`,
          }).catch((e) => console.warn("[FB-DEBUG] postToWall check-in failed:", e));

          setPointsEarned(earned);
          // Tap-to-spin (plan 3.1): see the bypass branch above.
          setMysteryBoxState("ready");
        } else {
          toast({ title: t("checkin.savedTitle", "Check-in saved!"), description: t("checkin.savedDesc", "Recorded successfully.") });
          setMysteryBoxState("ready");
        }

        return { status: checkinStatus, pointsEarned: earned, notes, symptomLevels };
      } catch (error: any) {
        toast({ title: t("checkin.errorTitle", "Error saving check-in"), description: error.message, variant: "destructive" });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [effectiveUserId, checkinStatus, notes, symptomLevels, hasCheckedInToday, today, t, toast, selectedMinutes, videoChoice, isTestingBypass, user]
  );

  // Reset today's check-in (admin only)
  const resetCheckIn = useCallback(async () => {
    if (!effectiveUserId) return;
    // Testing bypass: just reset local state + clear localStorage (no Supabase)
    if (isTestingBypass) {
      if (overrideUserId) {
        localStorage.removeItem(`fb_mock_checkin_${overrideUserId}_${today}`);
      } else {
        clearDevCheckIn();
      }
      setHasCheckedInToday(false);
      setCheckinStatus(null);
      setNotes("");
      setMysteryBoxState("hidden");
      setPointsEarned(0);
      toast({ title: t("checkin.resetTitle", "Check-in reset"), description: t("checkin.resetDesc", "You can now check in again.") });
      return;
    }
    setIsLoading(true);
    try {
      await (supabase.from("daily_checkins") as any).delete().eq("user_id", effectiveUserId).eq("checkin_date", today);
      setHasCheckedInToday(false);
      setCheckinStatus(null);
      setNotes("");
      setMysteryBoxState("hidden");
      setPointsEarned(0);
      toast({ title: t("checkin.resetTitle", "Check-in reset"), description: t("checkin.resetDesc", "You can now check in again.") });
    } catch (err: any) {
      toast({ title: t("checkin.resetError", "Error resetting"), description: err.message, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  }, [effectiveUserId, today, t, toast, isTestingBypass]);

  /**
   * Re-read wellness params from Tier-1 storage (plan 3.1 follow-up).
   * Called when the flow opens so settings changes made moments ago are
   * reflected immediately, even on a long-lived hook instance. Existing
   * slider values carry over by param name; new params start at 0,
   * removed params drop out.
   */
  const refreshWellnessParams = useCallback(() => {
    const params = getWellnessParams(effectiveUserId);
    const effectiveParams = params.length > 0 ? params : DEFAULT_WELLNESS_PARAMS;
    setUserSymptoms(effectiveParams);
    setSymptomLevels((prev) => {
      const next: Record<string, number> = {};
      effectiveParams.forEach((s) => {
        next[s] = prev[s] ?? 0;
      });
      return next;
    });
  }, [effectiveUserId]);

  return {
    isLoading, setIsLoading,
    isFetching,
    checkinStatus, setCheckinStatus,
    videoChoice, setVideoChoice,
    suggestedVideo, setSuggestedVideo,
    selectedMinutes, setSelectedMinutes,
    notes, setNotes,
    hasCheckedInToday, setHasCheckedInToday,
    streak, stats, pastJournals,
    userSymptoms, symptomLevels, setSymptomLevels, refreshWellnessParams,
    userTeam, setUserTeam,
    smartwatchDetected, setSmartwatchDetected,
    deviceMetrics,
    pointsEarned, setPointsEarned,
    mysteryBoxState, setMysteryBoxState,
    // Testing/preview mode: CheckInFlow resets the box on open so the
    // platform admin can run the full flow repeatedly (plan 3.1).
    isTestingBypass,
    prevScore,
    today,
    submitCheckIn,
    resetCheckIn,
    refetch: fetchTodayCheckIn,
    // Expose overrideUserId so CheckInFlow can write activity_log to the
    // FreeBrainer's ID when a BrainLover checks in on their behalf.
    _overrideUserId: effectiveUserId,
  };
}
