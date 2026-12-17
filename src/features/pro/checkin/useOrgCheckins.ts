import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";

/** Points credited for one faculty-recorded proxy check-in (migration 02 default). */
export const POINTS_PER_CHECKIN = 10;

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
  const [isLoading, setIsLoading] = useState(true);

  const fetchCheckins = useCallback(async () => {
    if (!orgId) {
      setCheckins([]);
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
        return;
      }
      setCheckins(data ?? []);
    } finally {
      setIsLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void fetchCheckins();
  }, [fetchCheckins]);

  /**
   * Record (or same-day re-record) a resident's check-in as the signed-in
   * faculty/director. Returns success; refetches so points + badges update.
   */
  const recordCheckIn = useCallback(
    async (residentId: string): Promise<boolean> => {
      if (!orgId || !user) return false;
      const { error } = await supabase.from("managed_checkins").upsert(
        {
          managed_freebrainer_id: residentId,
          org_id: orgId,
          checked_by: user.id,
          checkin_date: localToday(),
          checkin_status: "moved",
          points_earned: POINTS_PER_CHECKIN,
        },
        { onConflict: "managed_freebrainer_id,checkin_date" }
      );
      if (error) {
        console.warn("[FB-DEBUG] recordCheckIn failed:", error.message);
        return false;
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

  return {
    totalPoints,
    checkinCount: checkins.length,
    checkedInTodayIds,
    isLoading,
    recordCheckIn,
    refetch: fetchCheckins,
  };
}
