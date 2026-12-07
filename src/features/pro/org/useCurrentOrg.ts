import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";

/** The signed-in user's active organization, flattened for display. */
export interface CurrentOrg {
  id: string;
  name: string;
  role: string;
}

/** PostgREST returns the many-to-one embed as an object, not an array. */
interface MembershipRow {
  org_id: string;
  role: string;
  organizations: { id: string; name: string } | null;
}

/**
 * Loads the organization the current user belongs to (active memberships only).
 *
 * Single read point for "which org am I in?" — used by org creation (to make
 * creation idempotent) and by every Pro screen that needs `org_id` for RLS:
 * dashboard, faculty invite, residents, proxy check-in.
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
      const { data, error } = await (supabase
        .from("org_memberships")
        .select("org_id, role, organizations ( id, name )")
        .eq("user_id", userId)
        .eq("status", "active")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle()) as { data: MembershipRow | null; error: { message: string } | null };

      if (error) {
        console.warn("[FB-DEBUG] useCurrentOrg fetch failed:", error.message);
        setOrg(null);
        return;
      }

      const embedded = data?.organizations;
      if (!data || !embedded) {
        setOrg(null);
        return;
      }

      setOrg({ id: embedded.id, name: embedded.name, role: data.role });
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchOrg();
  }, [fetchOrg]);

  return { org, isLoading, refetch: fetchOrg };
}
