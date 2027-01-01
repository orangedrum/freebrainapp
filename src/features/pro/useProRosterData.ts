/**
 * useProRosterData — Shared data hook for Pro dashboard components.
 *
 * Fetches all FreeBrainers linked to a BrainLover Pro (via caregiver_links
 * + managed_freebrainers), their profiles, today's check-in status, latest
 * streak, and 30-day check-in history for aggregate stats.
 *
 * Tier 2 (Supabase): All data here is non-sensitive social data (check-in
 * completions, streaks, display names, conditions). No Tier 1 symptom data
 * is fetched — that stays in localStorage on the FreeBrainer's device.
 *
 * Used by: ProRosterTable, ProFacilityOverview, ProFreeBrainerDetailDrawer.
 */
import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { fetchVisibleCareLists, fetchResidentCheckinDays } from "@/lib/orgScope";
import { summarizeCheckIns, type CheckInRow } from "@/lib/checkinStats";

export interface RosterEntry {
  user_id: string;
  display_name: string;
  condition: string | null;
  has_checked_in_today: boolean;
  streak: number;
  /** 30-day check-in history (dates only, for aggregate stats) */
  recent_checkin_dates: string[];
}

export interface FacilityStats {
  totalFreeBrainers: number;
  checkedInToday: number;
  /** Percentage of FreeBrainers who checked in today */
  checkInRate: number;
  /** Sum of all FreeBrainer streaks */
  totalStreakDays: number;
  /** Average streak across all FreeBrainers */
  avgStreak: number;
  /** Longest active streak among all FreeBrainers */
  longestStreak: number;
  /** Name of the FreeBrainer with the longest streak */
  longestStreakName: string | null;
  /** 30-day check-in count across all FreeBrainers */
  total30DayCheckins: number;
}

export function useProRosterData(proId: string | undefined) {
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadRoster = useCallback(async () => {
    if (!proId) return;
    setIsLoading(true);
    try {
      // 1+2. Linked FreeBrainers + managed sub-accounts, personal rows
      // UNION the viewer's whole org (orgScope) — a faculty member must
      // see residents the director added, not only their own rows. This
      // is the same single scope read every other list surface uses.
      const { managedFreebrainers: managed, caregiverLinks: links } =
        await fetchVisibleCareLists(proId, "id, display_name, conditions", "patient_id");

      const allIds = Array.from(
        new Set([
          ...links.map((l) => l.patient_id),
          ...managed.map((m) => m.id),
        ])
      ).filter(Boolean);

      if (allIds.length === 0) {
        setRoster([]);
        return;
      }

      // 3. Fetch profiles for all FreeBrainers. `profiles` has NO
      // `condition` column (it lives in medical_profiles) — selecting it
      // made PostgREST 400 the WHOLE query, silently zeroing profile
      // names/conditions for linked residents.
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, display_name")
        .in("user_id", allIds);

      const profileMap = new Map<string, any>();
      (profiles || []).forEach((p: any) => profileMap.set(p.user_id, p));

      // Conditions live in `medical_profiles.neurological_condition` (the
      // `profiles.condition` the old select asked for never existed).
      // Best-effort: a failed/RLS-hidden read just leaves condition null,
      // same graceful fallback the managed-row conditions already use.
      const { data: medicalProfiles } = await supabase
        .from("medical_profiles")
        .select("user_id, neurological_condition")
        .in("user_id", allIds);
      const conditionMap = new Map<string, string>();
      (medicalProfiles || []).forEach((mp: any) => {
        if (mp?.user_id && mp?.neurological_condition) {
          conditionMap.set(mp.user_id, mp.neurological_condition);
        }
      });

      // Managed sub-accounts have no `profiles` row (hosted data — no
      // auth.users entry), so fall back to their `managed_freebrainers`
      // display_name instead of "FreeBrainer".
      const managedNames = new Map<string, string>();
      const managedConditions = new Map<string, string>();
      managed.forEach((m: any) => {
        if (m.id && m.display_name) managedNames.set(m.id, m.display_name);
        if (m.id && m.conditions) managedConditions.set(m.id, m.conditions);
      });

      // 4-6. ONE 30-day `daily_checkins` fetch drives today status,
      // streak and recent dates. (This used to select a `streak_count`
      // column that exists in no migration — the query failed in
      // production and silently zeroed the roster. Streak now comes
      // from the shared summarizeCheckIns, same as every other surface.)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const sinceStr = thirtyDaysAgo.toISOString().split("T")[0];

      // Union of managed_checkins + daily_checkins (orgScope): the
      // landing records into managed first, so today/streak here can
      // never disagree with the landing even if the daily mirror is
      // blocked in production.
      const recentCheckins = await fetchResidentCheckinDays(allIds, sinceStr);

      const todayDate = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const todayStr = `${todayDate.getFullYear()}-${pad(todayDate.getMonth() + 1)}-${pad(todayDate.getDate())}`;

      const rowsByUser = new Map<string, CheckInRow[]>();
      recentCheckins.forEach((c) => {
        if (!rowsByUser.has(c.user_id)) rowsByUser.set(c.user_id, []);
        rowsByUser.get(c.user_id)!.push(c);
      });

      const checkedInTodayIds = new Set<string>();
      const streakMap = new Map<string, number>();
      const recentDatesMap = new Map<string, string[]>();
      rowsByUser.forEach((rows, uid) => {
        if (rows.some((r) => r.checkin_date === todayStr)) checkedInTodayIds.add(uid);
        streakMap.set(uid, summarizeCheckIns(rows).streak);
        recentDatesMap.set(uid, Array.from(new Set(rows.map((r) => r.checkin_date))));
      });

      // Fail-loud verdict (AGENTS.md §12.3): one line naming exactly what
      // the roster queried and what the union returned, so a landing ↔
      // roster disagreement is diagnosable from a single console paste
      // instead of a theory (ids expose duplicate/mismatched residents,
      // dates expose timezone/format drift, unionRows=0 exposes RLS).
      console.warn(
        `[FB-DEBUG] roster verdict: today=${todayStr} entries=[${allIds
          .map((id) => `${id}=${checkedInTodayIds.has(id) ? "Y" : "N"}`)
          .join(", ")}] unionRows=${recentCheckins.length} unionSample=${recentCheckins
          .slice(-8)
          .map((d) => `${d.user_id}@${d.checkin_date}`)
          .join(" ")}`
      );

      // 7. Build roster entries
      const entries: RosterEntry[] = allIds.map((id) => {
        const profile = profileMap.get(id);
        return {
          user_id: id,
          display_name: profile?.display_name || managedNames.get(id) || "FreeBrainer",
          condition: managedConditions.get(id) || conditionMap.get(id) || null,
          has_checked_in_today: checkedInTodayIds.has(id),
          streak: streakMap.get(id) || 0,
          recent_checkin_dates: recentDatesMap.get(id) || [],
        };
      });

      setRoster(entries);
    } catch (err) {
      console.error("Error loading Pro roster:", err);
    } finally {
      setIsLoading(false);
    }
  }, [proId]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  /** Compute aggregate facility stats from the roster */
  const computeStats = (): FacilityStats => {
    if (roster.length === 0) {
      return {
        totalFreeBrainers: 0,
        checkedInToday: 0,
        checkInRate: 0,
        totalStreakDays: 0,
        avgStreak: 0,
        longestStreak: 0,
        longestStreakName: null,
        total30DayCheckins: 0,
      };
    }

    const checkedInToday = roster.filter((r) => r.has_checked_in_today).length;
    const totalStreakDays = roster.reduce((sum, r) => sum + r.streak, 0);
    const total30DayCheckins = roster.reduce(
      (sum, r) => sum + r.recent_checkin_dates.length,
      0
    );

    let longestStreak = 0;
    let longestStreakName: string | null = null;
    roster.forEach((r) => {
      if (r.streak > longestStreak) {
        longestStreak = r.streak;
        longestStreakName = r.display_name;
      }
    });

    return {
      totalFreeBrainers: roster.length,
      checkedInToday,
      checkInRate: Math.round((checkedInToday / roster.length) * 100),
      totalStreakDays,
      avgStreak: Math.round(totalStreakDays / roster.length),
      longestStreak,
      longestStreakName,
      total30DayCheckins,
    };
  };

  return {
    roster,
    isLoading,
    loadRoster,
    stats: computeStats(),
  };
}
