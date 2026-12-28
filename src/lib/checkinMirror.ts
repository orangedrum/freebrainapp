/**
 * checkinMirror — keeps the two Pro check-in tables in agreement from the
 * full-flow direction.
 *
 * Why two tables: `managed_checkins` is the Pro source of truth (landing
 * badges, points summary, staff leaderboard — all org-scoped reads);
 * `daily_checkins` feeds every other surface (roster union, status cards,
 * drawer history, weekly chart). The landing's `recordCheckIn` writes
 * managed FIRST and mirrors to daily. The full check-in flow
 * (CheckInFlow / BrainLoverCheckInModal on /pro) writes daily only — so a
 * resident checked in through the flow showed unchecked on /pro/account.
 * This helper closes that gap: after a daily write, ensure the matching
 * managed row exists for org-hosted residents.
 *
 * Skips by design (not failure):
 *  - no `managed_freebrainers` row → ordinary linked FreeBrainer; no org
 *    landing badge exists for them, nothing to mirror
 *  - `org_id` null → personal sub-account, invisible to the org-scoped
 *    landing read, nothing to mirror
 *  - row already exists → the landing recorded it first; its points
 *    credit already ran, never double-credit
 *
 * Best-effort: every failure logs a [FB-DEBUG] verdict and never fails
 * the check-in itself (AGENTS.md §12.3).
 */
import { supabase } from "@/lib/supabase";

/** Points credited for one faculty-recorded proxy check-in (migration 02 default). */
export const POINTS_PER_CHECKIN = 10;

export interface EnsureManagedCheckinParams {
  /** The resident's id (managed_freebrainers id or linked user id). */
  residentId: string;
  /** Local calendar date of the check-in (`YYYY-MM-DD`). */
  checkinDate: string;
  /** `moved` | `rest_day` | `flare_up`. */
  checkinStatus: string;
  /** The signed-in user recording on behalf of the resident. */
  checkedBy: string;
  movementType?: string | null;
}

/**
 * Ensure `managed_checkins` has a row for (resident, date) after a
 * `daily_checkins` write. Returns true only when a NEW row was inserted,
 * so the caller can credit the recorder exactly once per resident-day.
 */
export async function ensureManagedCheckin({
  residentId,
  checkinDate,
  checkinStatus,
  checkedBy,
  movementType,
}: EnsureManagedCheckinParams): Promise<boolean> {
  try {
    const { data: managed, error: managedError } = await supabase
      .from("managed_freebrainers")
      .select("id, org_id")
      .eq("id", residentId)
      .maybeSingle();
    if (managedError) {
      console.warn("[FB-DEBUG] ensureManagedCheckin resident read failed:", managedError.message);
      return false;
    }
    if (!managed?.org_id) return false;

    const { data: existing, error: existingError } = await supabase
      .from("managed_checkins")
      .select("id")
      .eq("managed_freebrainer_id", residentId)
      .eq("checkin_date", checkinDate)
      .maybeSingle();
    if (existingError) {
      console.warn("[FB-DEBUG] ensureManagedCheckin pre-check failed:", existingError.message);
      return false;
    }
    if (existing) return false;

    const { error: insertError } = await supabase.from("managed_checkins").insert({
      managed_freebrainer_id: residentId,
      org_id: managed.org_id,
      checked_by: checkedBy,
      checkin_date: checkinDate,
      checkin_status: checkinStatus,
      movement_type: movementType ?? null,
      points_earned: POINTS_PER_CHECKIN,
    });
    if (insertError) {
      console.warn("[FB-DEBUG] ensureManagedCheckin insert failed:", insertError.message);
      return false;
    }
    console.warn(
      `[FB-DEBUG] ensureManagedCheckin mirrored ${residentId}@${checkinDate} (${checkinStatus})`
    );
    return true;
  } catch (e) {
    console.warn("[FB-DEBUG] ensureManagedCheckin threw:", e);
    return false;
  }
}
