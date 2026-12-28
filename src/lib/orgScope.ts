/**
 * orgScope — one code path for "what does this user see: their own rows,
 * or every row of their organization?"
 *
 * Reasoning (docs/PRO_B2B_PLAN.md): everything created under an org is
 * visible to ALL org members. Personal-scoped client queries
 * (`.eq("managed_by", me)` / `.eq("caregiver_id", me)`) only ever return
 * rows the viewer created themselves — which is how a faculty member saw
 * "No Linked FreeBrainer Yet" for residents the director added. That was
 * the client-side twin of the SQL gap migration 69 closed.
 *
 * One Code Path (AGENTS.md §1): these helpers always run the ORIGINAL
 * personal query byte-for-byte, and additionally run the org query only
 * when the user has an active org membership, merging by row key. Users
 * without an org get exactly the pre-org result set — zero regression
 * surface for the consumer tier.
 *
 * Plain chained queries only — no PostgREST embeds — so the dev-bypass
 * mock client (src/lib/mockSupabase.ts) runs identical code (AGENTS.md §4).
 * RLS already permits org-member reads (migrations 62/66/69): this file
 * changes the CLIENT-side filter only. No SQL required.
 */
import { supabase } from "@/lib/supabase";
import { isDevBypassMode } from "@/lib/devBypass";
import { seedDevProTables } from "@/lib/devBypassProSeed";

/** One active `org_memberships` row — the minimum "which org am I in?" data. */
export interface ActiveOrgMembership {
  org_id: string;
  role: string;
}

/** A `managed_freebrainers` row — only the fields list surfaces read. */
export interface ManagedFreeBrainerRow {
  id: string;
  display_name?: string | null;
  conditions?: string | null;
  share_consent?: boolean | null;
  avatar_url?: string | null;
  deletion_scheduled_at?: string | null;
}

/** A `caregiver_links` row — only the fields list surfaces read. */
export interface CaregiverLinkRow {
  patient_id: string;
  caregiver_id?: string | null;
  org_id?: string | null;
}

/** Merged lists of every care row the signed-in user may see. */
export interface VisibleCareLists {
  managedFreebrainers: ManagedFreeBrainerRow[];
  caregiverLinks: CaregiverLinkRow[];
}

/**
 * The user's active org membership, or null (no org / read failed).
 *
 * Single read point for the membership query — shared by useCurrentOrg and
 * the list helpers below, so the filter set (user_id + status + order) can
 * never drift between call sites. A failed read logs and degrades to null
 * (callers fall back to personal scope), never throws.
 */
export async function fetchActiveOrgMembership(
  userId: string
): Promise<ActiveOrgMembership | null> {
  if (!userId) return null;

  // Preview data must exist before reading it — same sanctioned seeding
  // pattern as useCurrentOrg / useBrainLoverData (AGENTS.md §4).
  if (isDevBypassMode()) seedDevProTables();

  try {
    const { data, error } = await supabase
      .from("org_memberships")
      .select("org_id, role")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn("[FB-DEBUG] orgScope membership read failed:", error.message);
      return null;
    }
    return (data as ActiveOrgMembership | null) ?? null;
  } catch (e) {
    console.warn("[FB-DEBUG] orgScope membership read threw:", e);
    return null;
  }
}

/**
 * Every managed FreeBrainer and caregiver link visible to `userId`:
 * their own rows UNION every row of their active org (deduplicated).
 *
 * `managedColumns` must include `id` and `linkColumns` must include
 * `patient_id` — those are the merge keys. The column lists stay with the
 * caller because each surface needs different fields.
 *
 * Order: personal rows first (legacy order), then org-only rows — so a
 * consumer's result set is unchanged byte-for-byte.
 */
export async function fetchVisibleCareLists(
  userId: string,
  managedColumns: string,
  linkColumns: string
): Promise<VisibleCareLists> {
  if (!userId) return { managedFreebrainers: [], caregiverLinks: [] };

  const membership = await fetchActiveOrgMembership(userId);
  const orgId = membership?.org_id ?? null;

  const [personalManaged, personalLinks] = await Promise.all([
    selectRows<ManagedFreeBrainerRow>("managed_freebrainers", managedColumns, [["managed_by", userId]]),
    selectRows<CaregiverLinkRow>("caregiver_links", linkColumns, [["caregiver_id", userId]]),
  ]);

  if (!orgId) {
    return { managedFreebrainers: personalManaged, caregiverLinks: personalLinks };
  }

  const [orgManaged, orgLinks] = await Promise.all([
    selectRows<ManagedFreeBrainerRow>("managed_freebrainers", managedColumns, [["org_id", orgId]]),
    selectRows<CaregiverLinkRow>("caregiver_links", linkColumns, [["org_id", orgId]]),
  ]);

  return {
    managedFreebrainers: mergeUnique(personalManaged, orgManaged, (row) => row?.id),
    caregiverLinks: mergeUnique(personalLinks, orgLinks, (row) => row?.patient_id),
  };
}

/** One resident check-in day, merged from both check-in tables. */
export interface ResidentCheckinDay {
  user_id: string;
  checkin_date: string;
  checkin_status: string | null;
  moved: boolean;
  duration_minutes: number | null;
  movement_type: string | null;
  symptom_levels?: unknown;
}

/**
 * Resident check-in days from BOTH tables, deduplicated by
 * (resident, date) — `daily_checkins` wins where both have the day.
 *
 * Why two sources: recording writes `managed_checkins` (landing) and
 * mirrors to `daily_checkins`, but the mirror can be blocked in
 * production (RLS via is_linked_brainlover, or no UNIQUE(user_id,
 * checkin_date) for the upsert). Every read surface (roster, weekly
 * chart, drawer) previously read `daily_checkins` only, so a blocked
 * mirror made a recorded check-in invisible everywhere except the
 * landing. Unioning at this single read point makes the surfaces
 * agree by construction. A failed source logs [FB-DEBUG] and the
 * other source still serves (AGENTS.md §12.3 fail-loud, not fail-silent).
 */
export async function fetchResidentCheckinDays(
  residentIds: string[],
  sinceDate: string
): Promise<ResidentCheckinDay[]> {
  if (residentIds.length === 0) return [];

  const byKey = new Map<string, ResidentCheckinDay>();

  // Managed first so daily rows (richer: duration/type/symptoms) win ties.
  try {
    const { data, error } = await supabase
      .from("managed_checkins")
      .select("managed_freebrainer_id, checkin_date, checkin_status")
      .in("managed_freebrainer_id", residentIds)
      .gte("checkin_date", sinceDate)
      .order("checkin_date", { ascending: true });
    if (error) {
      console.warn("[FB-DEBUG] fetchResidentCheckinDays managed read failed:", error.message);
    } else {
      for (const r of (data ?? []) as Array<Record<string, unknown>>) {
        const status = (r.checkin_status as string | null) ?? null;
        byKey.set(`${r.managed_freebrainer_id}|${r.checkin_date}`, {
          user_id: String(r.managed_freebrainer_id),
          checkin_date: String(r.checkin_date),
          checkin_status: status,
          moved: status === "moved",
          duration_minutes: status === "moved" ? 20 : 0,
          movement_type: null,
        });
      }
    }
  } catch (e) {
    console.warn("[FB-DEBUG] fetchResidentCheckinDays managed read threw:", e);
  }

  try {
    const { data, error } = await supabase
      .from("daily_checkins")
      .select("user_id, checkin_date, checkin_status, moved, duration_minutes, movement_type, symptom_levels")
      .in("user_id", residentIds)
      .gte("checkin_date", sinceDate)
      .order("checkin_date", { ascending: true });
    if (error) {
      console.warn("[FB-DEBUG] fetchResidentCheckinDays daily read failed:", error.message);
    } else {
      for (const r of (data ?? []) as Array<Record<string, unknown>>) {
        byKey.set(`${r.user_id}|${r.checkin_date}`, {
          user_id: String(r.user_id),
          checkin_date: String(r.checkin_date),
          checkin_status: (r.checkin_status as string | null) ?? null,
          moved: !!r.moved,
          duration_minutes: (r.duration_minutes as number | null) ?? null,
          movement_type: (r.movement_type as string | null) ?? null,
          symptom_levels: r.symptom_levels,
        });
      }
    }
  } catch (e) {
    console.warn("[FB-DEBUG] fetchResidentCheckinDays daily read threw:", e);
  }

  return Array.from(byKey.values()).sort((a, b) =>
    a.checkin_date < b.checkin_date ? -1 : a.checkin_date > b.checkin_date ? 1 : 0
  );
}

/**
 * One non-fatal select. List surfaces degrade to [] with a logged verdict
 * ([FB-DEBUG], AGENTS.md §12.3) instead of crashing the whole dashboard.
 */
async function selectRows<T>(
  table: string,
  columns: string,
  filters: Array<[string, unknown]>
): Promise<T[]> {
  try {
    let query = supabase.from(table).select(columns);
    for (const [column, value] of filters) {
      query = query.eq(column, value);
    }
    const { data, error } = await query;
    if (error) {
      console.warn(`[FB-DEBUG] orgScope ${table} read failed:`, error.message);
      return [];
    }
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.warn(`[FB-DEBUG] orgScope ${table} read threw:`, e);
    return [];
  }
}

/** Personal rows first (legacy order), then org rows not already present. */
function mergeUnique<T>(
  personal: T[],
  org: T[],
  keyOf: (row: T) => unknown
): T[] {
  const seen = new Set(personal.map(keyOf));
  const merged = [...personal];
  for (const row of org) {
    const key = keyOf(row);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }
  return merged;
}
