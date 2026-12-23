/**
 * usePatientCheckInState — today's check-in / encouragement / boost status
 * for the currently selected FreeBrainer (the proxy-target widget state).
 *
 * Extracted verbatim from useBrainLoverData (AGENTS.md §1: max 300 lines
 * per file). No logic changed — same state, same loader, same keys.
 *
 * Dev-bypass reads `fb_mock_*` localStorage keys directly; the real path
 * reads `daily_checkins` matched by checkin_date (viewer's LOCAL date),
 * never created_at (UTC) — a UTC match misses the morning after and
 * double-counts late evenings.
 */
import { useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";

/** A `daily_checkins` row (or the dev-bypass mock) as the status card reads it. */
export interface TodayCheckInDetails {
  checkin_status?: string;
}

export function usePatientCheckInState() {
  const [hasCheckedInToday, setHasCheckedInToday] = useState<boolean>(false);
  const [todayCheckInDetails, setTodayCheckInDetails] = useState<TodayCheckInDetails | null>(null);
  const [hasEncouragedToday, setHasEncouragedToday] = useState<boolean>(false);
  const [hasBoostedToday, setHasBoostedToday] = useState<boolean>(false);
  const [encouragementCount, setEncouragementCount] = useState<number>(1);

  const loadPatientCheckIn = useCallback(async (patientId: string) => {
    const todayStr = new Date().toISOString().split("T")[0];

    // ── Dev-bypass: read from localStorage mock key, never hit Supabase ──
    if (patientId.startsWith("dev-patient-") || patientId === "dev-user-id") {
      const mockKey = `fb_mock_checkin_${patientId}_${todayStr}`;
      const mockChecked = localStorage.getItem(mockKey);
      if (mockChecked) {
        setHasCheckedInToday(true);
        try {
          setTodayCheckInDetails(JSON.parse(mockChecked));
        } catch (e) {
          setTodayCheckInDetails({ checkin_status: "moved" });
        }
      } else {
        setHasCheckedInToday(false);
        setTodayCheckInDetails(null);
      }
      const encState = localStorage.getItem(`fb_encouraged_${patientId}_${todayStr}`);
      if (encState) {
        setHasEncouragedToday(true);
        try {
          const parsed = JSON.parse(encState);
          setEncouragementCount(parsed.count || 1);
        } catch (e) { /* corrupt mock entry — keep default count */ }
      } else {
        setHasEncouragedToday(false);
        setEncouragementCount(1);
      }
      const boostState = localStorage.getItem(`fb_boosted_${patientId}_${todayStr}`);
      setHasBoostedToday(!!boostState);
      return;
    }

    // ── Real Supabase path: match by checkin_date (local), NOT created_at (UTC) ──
    const { data: todayCheckIn } = await supabase
      .from("daily_checkins")
      .select("*")
      .eq("user_id", patientId)
      .eq("checkin_date", todayStr)
      .maybeSingle();

    if (todayCheckIn) {
      setHasCheckedInToday(true);
      setTodayCheckInDetails(todayCheckIn);
    } else {
      setHasCheckedInToday(false);
      setTodayCheckInDetails(null);
    }

    const encState = localStorage.getItem(`fb_encouraged_${patientId}_${todayStr}`);
    if (encState) {
      setHasEncouragedToday(true);
      try {
        const parsed = JSON.parse(encState);
        setEncouragementCount(parsed.count || 1);
      } catch (e) { /* corrupt cache — keep default count */ }
    } else {
      setHasEncouragedToday(false);
      setEncouragementCount(1);
    }
    const boostState = localStorage.getItem(`fb_boosted_${patientId}_${todayStr}`);
    setHasBoostedToday(!!boostState);
  }, []);

  return {
    hasCheckedInToday,
    todayCheckInDetails,
    hasEncouragedToday,
    setHasEncouragedToday,
    hasBoostedToday,
    setHasBoostedToday,
    encouragementCount,
    setEncouragementCount,
    loadPatientCheckIn,
  };
}
