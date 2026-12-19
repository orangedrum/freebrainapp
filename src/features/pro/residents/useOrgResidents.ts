import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { createManagedLink } from "@/lib/caregiverLink";
import { ensureOrgTeam } from "@/lib/orgTeam";
import { useAuth } from "@/contexts/AuthContext";

/** One org-scoped managed FreeBrainer, flattened for the residents list. */
export interface OrgResident {
  id: string;
  display_name: string;
  conditions: string | null;
  location: string | null;
  created_at: string;
}

/** Form input for adding a resident. Empty optionals become NULL. */
export interface ResidentInput {
  display_name: string;
  conditions: string;
  location: string;
}

/**
 * Loads and creates the organization's managed FreeBrainers
 * (PRO_B2B_PLAN step 2.3).
 *
 * RLS (migration 62): SELECT and INSERT are org-scoped — the row carries
 * `org_id` (proof of membership) AND `managed_by` (the legacy personal proof
 * from migration 02), so either policy admits it. A resident is hosted data:
 * no `auth.users` row is ever created for it.
 *
 * One code path in both modes — the mock client intercepts at
 * `src/lib/supabase.ts`, no `isDevBypassUser()` branches here (AGENTS.md §1).
 */
export function useOrgResidents(orgId: string | null) {
  const { user } = useAuth();
  const [residents, setResidents] = useState<OrgResident[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchResidents = useCallback(async () => {
    if (!orgId) {
      setResidents([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { data, error } = await (supabase
        .from("managed_freebrainers")
        .select("id, display_name, conditions, location, created_at")
        .eq("org_id", orgId)
        .order("created_at", { ascending: true })) as {
        data: OrgResident[] | null;
        error: { message: string } | null;
      };
      if (error) {
        console.warn("[FB-DEBUG] useOrgResidents read failed:", error.message);
        setResidents([]);
        return;
      }
      setResidents(data ?? []);
    } finally {
      setIsLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void fetchResidents();
  }, [fetchResidents]);

  /**
   * Insert one resident for the current org. Returns success, after refetching.
   *
   * A managed FreeBrainer is always TWO rows (see lib/caregiverLink.ts): the
   * resident itself, then the `caregiver_links` row that makes it show up as
   * a Linked FreeBrainer / Sub-Account everywhere the app reads links.
   * Without the second row the resident exists only on this org dashboard.
   */
  const addResident = useCallback(
    async (input: ResidentInput): Promise<boolean> => {
      if (!orgId || !user) return false;
      const { data: created, error } = await supabase
        .from("managed_freebrainers")
        .insert({
          org_id: orgId,
          managed_by: user.id,
          display_name: input.display_name.trim(),
          conditions: input.conditions.trim() || null,
          location: input.location.trim() || null,
          avatar_url: "",
        })
        .select("id")
        .single();
      if (error || !created) {
        console.warn(
          "[FB-DEBUG] addResident failed:",
          error?.message ?? "no row returned"
        );
        return false;
      }
      // Second row: link the resident to the adder (org-tagged so delete_org
      // purges it). Non-fatal on failure — the resident itself already exists.
      await createManagedLink(user.id, created.id, { orgId });
      // Org-as-team (migration 67): the resident joins the org's own team.
      // Non-fatal — ensureOrgTeam swallows and logs failures.
      await ensureOrgTeam(orgId, created.id);
      await fetchResidents();
      return true;
    },
    [orgId, user, fetchResidents]
  );

  return { residents, isLoading, addResident, refetch: fetchResidents };
}
