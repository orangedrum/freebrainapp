/**
 * checkinMirror — keeps the two Pro check-in tables in agreement.
 *
 * Why two tables: `managed_checkins` is the Pro source of truth (landing
 * badges, points summary, staff leaderboard — all org-scoped reads);
 * `daily_checkins` feeds every other surface (roster union, status cards,
 * drawer history, weekly chart). The landing's `recordCheckIn` writes
 * managed FIRST and mirrors to daily; the full check-in flow writes daily
 * only, so `ensureManagedCheckin` mirrors it back into managed. Both
 * directions go through `writeManagedCheckinOnce` so the "credit the
 * recorder exactly once per resident-day" contract has ONE implementation:
 * the credit fires only when THIS call's INSERT lands the row.
 *
 * Atomicity: a pre-check alone is racy (two writers can both observe "no
 * row"). The insert is the gate — the UNIQUE(managed_freebrainer_id,
 * checkin_date) constraint (migration 02) makes the losing writer fail
 * with 23505, which we treat as "exists" (then refresh status fields, S3)
 * and never credit. The pre-check only fast-paths the common re-record.
 *
 * Skips by design (logged, not failures):
 *  - no `managed_freebrainers` row → ordinary linked FreeBrainer, or the
 *    row is hidden by RLS from this caller; either way no org landing
 *    badge exists for them, nothing to mirror (the verdict line keeps the
 *    two indistinguishable cases honest instead of silent)
 *  - `org_id` null → personal sub-account, invisible to the org-scoped
 *    landing read, nothing to mirror
 *
 * Best-effort: every failure logs a [FB-DEBUG] verdict and never fails
 * the check-in itself (AGENTS.md §12.3).
 */
import { supabase } from "@/lib/supabase";

/** Points credited for one faculty-recorded proxy check-in (migration 02 default). */
export const POINTS_PER_CHECKIN = 10;

export interface ManagedCheckinRow {
  managed_freebrainer_id: string;
  org_id: string;
  checked_by: string;
  checkin_date: string;
  checkin_status: string;
  movement_type?: string | null;
  points_earned: number;
}

export type ManagedCheckinWrite =
  | "inserted" // this call created the row — caller may credit the recorder
  | "exists" // row already there (or a concurrent writer won) — never credit
  | "unknown" // row written via fallback upsert after a failed pre-check — withhold credit
  | "failed"; // nothing written

function isUniqueViolation(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "23505" || /23505|duplicate key|unique/i.test(error.message ?? "");
}

const CONFLICT_COLUMNS = "managed_freebrainer_id,checkin_date";

/** Refresh the mutable fields on an existing resident-day row (re-record path). */
async function refreshExistingManagedCheckin(row: ManagedCheckinRow): Promise<void> {
  const { error } = await supabase
    .from("managed_checkins")
    .update({
      checked_by: row.checked_by,
      checkin_status: row.checkin_status,
      movement_type: row.movement_type ?? null,
      points_earned: row.points_earned,
    })
    .eq("managed_freebrainer_id", row.managed_freebrainer_id)
    .eq("checkin_date", row.checkin_date);
  if (error) {
    console.warn("[FB-DEBUG] managed check-in refresh failed:", error.message);
  }
}

/**
 * Write one resident-day `managed_checkins` row, exactly once across all
 * writers. Returns how the row ended up so callers credit the recorder
 * only on "inserted".
 */
export async function writeManagedCheckinOnce(row: ManagedCheckinRow): Promise<ManagedCheckinWrite> {
  const { data: existing, error: existingError } = await supabase
    .from("managed_checkins")
    .select("id")
    .eq("managed_freebrainer_id", row.managed_freebrainer_id)
    .eq("checkin_date", row.checkin_date)
    .maybeSingle();

  if (existingError) {
    // Newness unknown — write via upsert so the check-in still records,
    // but withhold the credit rather than risk double-counting.
    console.warn("[FB-DEBUG] managed check-in pre-check failed:", existingError.message);
    const { error: upsertError } = await supabase
      .from("managed_checkins")
      .upsert(row, { onConflict: CONFLICT_COLUMNS });
    if (upsertError) {
      console.warn("[FB-DEBUG] managed check-in upsert failed:", upsertError.message);
      return "failed";
    }
    return "unknown";
  }

  if (existing) {
    await refreshExistingManagedCheckin(row);
    return "exists";
  }

  const { error: insertError } = await supabase.from("managed_checkins").insert(row);
  if (!insertError) return "inserted";
  if (isUniqueViolation(insertError)) {
    // A concurrent writer (landing or flow) won the race between our
    // pre-check and insert. Their row stands; refresh its status fields
    // and NEVER credit — this is the double-credit guard.
    console.warn(
      `[FB-DEBUG] managed check-in insert lost race for ${row.managed_freebrainer_id}@${row.checkin_date} (23505) — treating as exists`
    );
    await refreshExistingManagedCheckin(row);
    return "exists";
  }
  console.warn("[FB-DEBUG] managed check-in insert failed:", insertError.message);
  return "failed";
}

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
    if (!managed) {
      console.warn(
        `[FB-DEBUG] ensureManagedCheckin skipped: no managed_freebrainers row visible for ${residentId} (non-hosted resident, or RLS-hidden from this caller)`
      );
      return false;
    }
    if (!managed.org_id) {
      console.warn(
        `[FB-DEBUG] ensureManagedCheckin skipped: ${residentId} is a personal sub-account (org_id null) — no org landing badge to mirror`
      );
      return false;
    }

    const outcome = await writeManagedCheckinOnce({
      managed_freebrainer_id: residentId,
      org_id: managed.org_id,
      checked_by: checkedBy,
      checkin_date: checkinDate,
      checkin_status: checkinStatus,
      movement_type: movementType ?? null,
      points_earned: POINTS_PER_CHECKIN,
    });
    if (outcome === "inserted") {
      console.warn(
        `[FB-DEBUG] ensureManagedCheckin mirrored ${residentId}@${checkinDate} (${checkinStatus})`
      );
      return true;
    }
    return false;
  } catch (e) {
    console.warn("[FB-DEBUG] ensureManagedCheckin threw:", e);
    return false;
  }
}
