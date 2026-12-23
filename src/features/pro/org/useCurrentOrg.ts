import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { fetchActiveOrgMembership } from "@/lib/orgScope";
import { syncCurrentUserToOrgTeam } from "@/lib/orgTeam";

/** The signed-in user's active organization, flattened for display. */
export interface CurrentOrg {
  id: string;
  name: string;
  role: string;
}

/** The org row needed for display. */
interface OrgRow {
  id: string;
  name: string;
}

/**
 * Loads the organization the current user belongs to (active memberships only).
 *
 * Single read point for "which org am I in?" — used by org creation (to make
 * creation idempotent) and by every Pro screen that needs `org_id` for RLS:
 * dashboard, faculty invite, residents, proxy check-in.
 *
 * Deliberately TWO plain queries instead of one PostgREST embed
 * (`organizations ( id, name )`): the dev-bypass mock client has no join
 * support, so an embed silently returns rows without the nested object and
 * every Pro screen would read "no org" forever (bug seen in step 2.1 testing).
 * Plain selects run identically on both clients.
 *
 * RLS: members read their own membership row; members read their org row
 * (migrations 55/56) — no elevated privileges involved.
 */
export function useCurrentOrg() {
  const { user } = useAuth();
  const userId = user?.id;
  const [org, setOrg] = useState<CurrentOrg | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchOrg = useCallback(async () => {
    if (!userId) {
      setOrg(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      // Membership read shared with orgScope (one filter set, one code path).
      // The org row is fetched separately — no PostgREST embed, because the
      // dev-bypass mock client has no join support (see orgScope.ts).
      const membership = await fetchActiveOrgMembership(userId);
      if (!membership) {
        setOrg(null);
        return;
      }

      const { data: orgRow, error: orgError } = await (supabase
        .from("organizations")
        .select("id, name")
        .eq("id", membership.org_id)
        .maybeSingle()) as { data: OrgRow | null; error: { message: string } | null };

      if (orgError) {
        console.warn("[FB-DEBUG] useCurrentOrg org read failed:", orgError.message);
        setOrg(null);
        return;
      }

      if (!orgRow) {
        setOrg(null);
        return;
      }

      setOrg({ id: orgRow.id, name: orgRow.name, role: membership.role });

      // Org-as-team (migration 67): fire-and-forget — puts the signed-in
      // member on the org's own team once per session. Never blocks render;
      // a failed sync retries on the next load (see orgTeam.ts).
      void syncCurrentUserToOrgTeam(orgRow.id);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchOrg();
  }, [fetchOrg]);

  return { org, isLoading, refetch: fetchOrg };
}
