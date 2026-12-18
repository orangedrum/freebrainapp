/**
 * caregiverLink — the single writer for "managed" caregiver_links rows.
 *
 * A managed FreeBrainer (consumer sub-account OR B2B org resident) is always
 * TWO rows: the `managed_freebrainers` record itself, plus a `caregiver_links`
 * row tying it to the person who owns it. Every "Linked FreeBrainer" list in
 * the app (profile network, community picker, pro roster) reads the link —
 * so a managed FreeBrainer without one is invisible there (PRO_B2B_PLAN 2.3).
 *
 * One writer, three callers — no duplicated inserts (AGENTS.md §1):
 *   - src/features/shared/useSubAccountCreate.ts   (consumer sub-accounts)
 *   - src/components/onboarding/bl/BLStepConnectFreeBrainer.tsx (invited BL)
 *   - src/features/pro/residents/useOrgResidents.ts (B2B org residents)
 *
 * Failure is non-fatal by design: the managed row already exists, so callers
 * carry on; the verdict is logged loud ([FB-DEBUG]) per AGENTS.md §12.
 */
import { supabase } from "@/lib/supabase";

export interface ManagedLinkOptions {
  /** Consumer onboarding sets "manage"; org residents leave it default. */
  managementMode?: string;
  /** Owning org for B2B residents — lets delete_org purge the link too. */
  orgId?: string;
}

/** Insert the managed link row. Returns true on success, false + log on failure. */
export async function createManagedLink(
  caregiverId: string,
  patientId: string,
  options: ManagedLinkOptions = {}
): Promise<boolean> {
  // Record<string, string> rather than the table's Insert type: migrations
  // added management_mode/org_id after the generated types were last run.
  const row: Record<string, string> = {
    caregiver_id: caregiverId,
    patient_id: patientId,
    status: "managed",
  };
  if (options.managementMode) row.management_mode = options.managementMode;
  if (options.orgId) row.org_id = options.orgId;

  const { error } = await supabase.from("caregiver_links").insert(row);
  if (error) {
    console.warn("[FB-DEBUG] createManagedLink failed:", error.message);
    return false;
  }
  return true;
}
