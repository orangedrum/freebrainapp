import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchVisibleCareLists, fetchResidentCheckinDays } from "@/lib/orgScope";
import { buildWeeklyMovement, type WeeklyMovementPoint } from "./weeklyMovement";

/**
 * useWeeklyOrgMovement — the merged Movement Insights series for the
 * signed-in org member's residents: every resident visible via
 * `fetchVisibleCareLists` (personal ∪ org, the one shared scope read),
 * their last ~5 weeks of `daily_checkins`, merged per week by
 * `buildWeeklyMovement`.
 *
 * Averages only: the symptom mean comes from each row's
 * `symptom_levels` when present (the preview seed writes them); raw
 * Tier-1 symptom logs stay on the resident's own device and are never
 * read here. Weeks without a severity render as a gap, not a guess.
 */
export function useWeeklyOrgMovement() {
  const { user } = useAuth();
  const [points, setPoints] = useState<WeeklyMovementPoint[]>([]);
  const [residentCount, setResidentCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user?.id) {
      setPoints([]);
      setResidentCount(0);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { managedFreebrainers, caregiverLinks } = await fetchVisibleCareLists(
        user.id,
        "id",
        "patient_id"
      );
      const residentIds = Array.from(
        new Set([
          ...managedFreebrainers.map((m) => m.id),
          ...caregiverLinks.map((l) => l.patient_id),
        ])
      ).filter(Boolean);
      setResidentCount(residentIds.length);
      if (residentIds.length === 0) {
        setPoints([]);
        return;
      }

      const since = new Date();
      since.setDate(since.getDate() - 35);
      // Union read (orgScope): landing-recorded check-ins count here
      // even if their daily_checkins mirror was blocked in prod.
      const days = await fetchResidentCheckinDays(
        residentIds,
        since.toISOString().split("T")[0]
      );
      setPoints(buildWeeklyMovement(days, { weeks: 4 }));
    } catch (e) {
      console.warn("[FB-DEBUG] weekly movement read threw:", e);
      setPoints([]);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return { points, residentCount, isLoading };
}
