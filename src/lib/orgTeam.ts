/**
 * orgTeam — the single client entry point for "an organization is its own
 * team" (plan: org-as-team, migration 67).
 *
 * All real logic lives in the `ensure_org_team` Postgres function so the
 * client, the dev-bypass mock (mockRpc.ts) and any future Edge Function
 * share ONE implementation (AGENTS.md §1 "One Code Path" / "Non-Redundant").
 * This file only wraps the RPC and guards against repeat calls.
 */

import { supabase } from "@/lib/supabase";

/** Orgs whose team sync already ran this session — one RPC per org per load. */
const syncedOrgIds = new Set<string>();

/**
 * Ensure the organization's team exists and put `memberId` (default: the
 * signed-in user) on it. Idempotent: creates the team only if missing, and
 * only adds members who are not already on a team.
 *
 * Returns the team id, or null on failure — never throws. Failure is
 * non-fatal by design: the next dashboard load retries, and no screen
 * breaks when the team is missing.
 */
export async function ensureOrgTeam(orgId: string, memberId?: string): Promise<string | null> {
  if (!orgId) return null;
  try {
    const params: Record<string, string> = { p_org_id: orgId };
    if (memberId) params.p_member_id = memberId;
    const { data, error } = (await supabase.rpc("ensure_org_team", params)) as {
      data: string | null;
      error: { message: string } | null;
    };
    if (error) {
      console.warn("[FB-DEBUG] ensureOrgTeam failed:", error.message);
      return null;
    }
    return (data as string | null) ?? null;
  } catch (err) {
    console.warn("[FB-DEBUG] ensureOrgTeam threw:", err);
    return null;
  }
}

/**
 * Once per session per org: put the signed-in member on the org team.
 * Called by useCurrentOrg after the org loads — covers directors (both
 * creation paths) and faculty who accepted an invite, with zero extra
 * UI. A failed sync is not remembered, so the next load retries.
 */
export async function syncCurrentUserToOrgTeam(orgId: string): Promise<void> {
  if (!orgId || syncedOrgIds.has(orgId)) return;
  syncedOrgIds.add(orgId);
  const teamId = await ensureOrgTeam(orgId);
  if (!teamId) syncedOrgIds.delete(orgId);
}
