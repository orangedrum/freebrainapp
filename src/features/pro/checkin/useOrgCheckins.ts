import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { addFreeBrainPoints } from "@/lib/scoreManager";
import { POINTS_PER_CHECKIN } from "@/lib/checkinMirror";
import { buildStaffLeaderboard, type StaffLeaderboardEntry } from "./staffLeaderboard";

/** Re-exported so same-feature callers keep one import site. */
export { POINTS_PER_CHECKIN };

/** One org-scoped managed check-in row, flattened for reads. */
export interface OrgCheckin {
  id: string;
  managed_freebrainer_id: string;
  checkin_date: string;
  points_earned: number | null;
  checked_by: string | null;
}

/** Local calendar date — `checkin_date` is a DATE and "today" is the faculty's today. */
function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Org check-ins: the read behind the points summary + status badges, and the
 * proxy write (PRO_B2B_PLAN steps 2.4 / 2.5).
 *
 * ONE query serves both consumers — the dashboard sums `points_earned` and
 * derives today's resident set from the same rows, so the card and the list
 * can never disagree.
 *
 * The write is an UPSERT on UNIQUE(managed_freebrainer_id, checkin_date)
 * (migration 02): recording the same resident twice in one day updates the
 * row instead of duplicating it — exactly the plan's "no duplicate row"
 * criterion. RLS (migration 62): org member via the resident join, and
 * `checked_by = auth.uid()` on insert. Same code in dev-bypass — the mock
 * client handles the composite onConflict (mockSupabase).
 */
export function useOrgCheckins(orgId: string | null) {
  const { user } = useAuth();
  const [checkins, setCheckins] = useState<OrgCheckin[]>([]);
  const [staffLeaderboard, setStaffLeaderboard] = useState<StaffLeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  /** Display names for the staff leaderboard — profiles are community-readable (Tier 2). */
  const fetchStaffNames = useCallback(
    async (rows: OrgCheckin[]): Promise<Map<string, string>> => {
      const ids = Array.from(
        new Set(rows.map((row) => row.checked_by).filter((id): id is string => !!id))
      );
      const names = new Map<string, string>();
      if (ids.length === 0) return names;
      try {
        const { data, error } = await (supabase
          .from("profiles")
          .select("user_id, display_name")
          .in("user_id", ids)) as {
          data: { user_id: string; display_name: string | null }[] | null;
          error: { message: string } | null;
        };
        if (error) {
          console.warn("[FB-DEBUG] staff names read failed:", error.message);
          return names;
        }
        (data ?? []).forEach((profile) => {
          if (profile.display_name) names.set(profile.user_id, profile.display_name);
        });
      } catch (e) {
        console.warn("[FB-DEBUG] staff names read threw:", e);
      }
      return names;
    },
    []
  );

  const fetchCheckins = useCallback(async () => {
    if (!orgId) {
      setCheckins([]);
      setStaffLeaderboard([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { data, error } = await (supabase
        .from("managed_checkins")
        .select("id, managed_freebrainer_id, checkin_date, points_earned, checked_by")
        .eq("org_id", orgId)
        .order("checkin_date", { ascending: false })) as {
        data: OrgCheckin[] | null;
        error: { message: string } | null;
      };
      if (error) {
        console.warn("[FB-DEBUG] useOrgCheckins read failed:", error.message);
        setCheckins([]);
        setStaffLeaderboard([]);
        return;
      }
      const rows = data ?? [];
      setCheckins(rows);
      setStaffLeaderboard(
        buildStaffLeaderboard(rows, await fetchStaffNames(rows))
      );
      // Fail-loud verdict (AGENTS.md §12.3): the landing's side of any
      // landing ↔ Faculty Tools disagreement — pairs with the roster's
      // `[FB-DEBUG] roster verdict` line.
      const todayNow = localToday();
      const todays = rows
        .filter((row) => row.checkin_date === todayNow)
        .map((row) => row.managed_freebrainer_id);
      console.warn(
        `[FB-DEBUG] landing verdict: today=${todayNow} rows=${rows.length} checkedToday=[${todays.join(", ")}]`
      );
    } finally {
      setIsLoading(false);
    }
  }, [orgId, fetchStaffNames]);

  useEffect(() => {
    void fetchCheckins();
  }, [fetchCheckins]);

  /**
   * Record (or same-day re-record) a resident's check-in as the signed-in
   * faculty/director. Returns success; refetches so points + badges update.
   *
   * Step 2.8: the FIRST record of a resident-day credits the recorder's own
   * FreeBrain score (`profiles.total_score` via `addFreeBrainPoints`) —
   * that is what lifts their org team on the team leaderboards. Re-records
   * are upserts on the same UNIQUE(resident, date) row, so they never
   * double-credit, and the resident is never credited (hosted residents
   * have no account). On a failed pre-check we skip the credit rather than
   * risk double-counting — the check-in itself still records.
   */
  const recordCheckIn = useCallback(
    async (residentId: string): Promise<boolean> => {
      if (!orgId || !user) return false;

      const today = localToday();
      let wasNew = false;
      const { data: existing, error: existingError } = await supabase
        .from("managed_checkins")
        .select("id")
        .eq("managed_freebrainer_id", residentId)
        .eq("checkin_date", today)
        .maybeSingle();
      if (existingError) {
        console.warn("[FB-DEBUG] recordCheckIn pre-check failed:", existingError.message);
      } else {
        wasNew = !existing;
      }

      const { error } = await supabase.from("managed_checkins").upsert(
        {
          managed_freebrainer_id: residentId,
          org_id: orgId,
          checked_by: user.id,
          checkin_date: today,
          checkin_status: "moved",
          points_earned: POINTS_PER_CHECKIN,
        },
        { onConflict: "managed_freebrainer_id,checkin_date" }
      );
      if (error) {
        console.warn("[FB-DEBUG] recordCheckIn failed:", error.message);
        return false;
      }

      // Mirror into `daily_checkins` — the table EVERY other surface
      // reads (legacy /pro roster + today badge, status/streak cards,
      // drawer history, weekly Movement Insights). `managed_checkins`
      // alone fed only the Pro dashboard, so a faculty check-in was
      // invisible on Faculty Tools. Same bridge the consumer proxy
      // check-in already writes (useCheckInData); migration 43's
      // trigger allows managed_freebrainers ids here and migration 69
      // lets org members write them. Best-effort: the managed row above
      // is the points source of truth, so a mirror failure logs loudly
      // but never rolls back a recorded check-in.
      // Existence-check then insert-or-update, NOT upsert: no
      // UNIQUE(user_id, checkin_date) exists in migrations, so an
      // ON CONFLICT upsert can fail outright in production while
      // succeeding against the mock client. Same pre-check shape as
      // the managed write above.
      const mirrorRow = {
        user_id: residentId,
        checkin_date: today,
        moved: true,
        checkin_status: "moved",
        duration_minutes: 20,
        movement_type: "Guided Video",
        notes: "",
        points_earned: POINTS_PER_CHECKIN,
      };
      const { data: existingDaily, error: dailyReadError } = await supabase
        .from("daily_checkins")
        .select("id")
        .eq("user_id", residentId)
        .eq("checkin_date", today)
        .maybeSingle();
      if (dailyReadError) {
        console.warn("[FB-DEBUG] recordCheckIn daily mirror pre-check failed:", dailyReadError.message);
      }
      const mirrorResult = existingDaily
        ? await supabase
            .from("daily_checkins")
            .update(mirrorRow)
            .eq("user_id", residentId)
            .eq("checkin_date", today)
        : await supabase.from("daily_checkins").insert(mirrorRow);
      if (mirrorResult.error) {
        console.warn(
          "[FB-DEBUG] recordCheckIn daily_checkins mirror failed:",
          mirrorResult.error.message
        );
      }

      if (wasNew) {
        const credited = await addFreeBrainPoints(user.id, POINTS_PER_CHECKIN);
        if (credited === null) {
          console.warn("[FB-DEBUG] proxy points not credited for", user.id);
        }
      }

      await fetchCheckins();
      return true;
    },
    [orgId, user, fetchCheckins]
  );

  const today = localToday();
  const checkedInTodayIds = new Set(
    checkins
      .filter((checkin) => checkin.checkin_date === today)
      .map((checkin) => checkin.managed_freebrainer_id)
  );
  const totalPoints = checkins.reduce((sum, checkin) => sum + (checkin.points_earned ?? 0), 0);
  const myPoints = checkins
    .filter((checkin) => checkin.checked_by === user?.id)
    .reduce((sum, checkin) => sum + (checkin.points_earned ?? 0), 0);

  return {
    totalPoints,
    myPoints,
    checkinCount: checkins.length,
    checkedInTodayIds,
    staffLeaderboard,
    checkins,
    isLoading,
    recordCheckIn,
    refetch: fetchCheckins,
  };
}
