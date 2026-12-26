import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

/** The `organizations.share_residents` row (migration 70). */
interface OrgSharingRow {
  share_residents: boolean;
}

/**
 * useOrgSharing (PRO_B2B_PLAN step 5.4) — the director's public/private
 * switch for resident data leaving the org.
 *
 * Reads the org's `share_residents` column once (default true = today's
 * behavior, fail-safe for a missing row) and writes it back on toggle.
 * The write is allowed by migration 56's "Directors can update their
 * organization" RLS policy; the community feed enforces the value
 * server-side (migration 70's community_posts policy), so a stale client
 * cannot leak a hidden resident.
 *
 * Same plain chained queries on both clients — the dev-bypass mock serves
 * `organizations` from `dev_table_organizations`.
 */
export function useOrgSharing(orgId: string | null) {
  const [shareResidents, setShareResidents] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("organizations")
          .select("share_residents")
          .eq("id", orgId)
          .maybeSingle();
        if (cancelled) return;
        if (error) {
          console.warn("[FB-DEBUG] useOrgSharing read failed:", error.message);
          return;
        }
        if (data && typeof (data as OrgSharingRow).share_residents === "boolean") {
          setShareResidents((data as OrgSharingRow).share_residents);
        }
      } catch (e) {
        console.warn("[FB-DEBUG] useOrgSharing read threw:", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  /** Optimistic toggle with rollback on failure. Returns success. */
  const setSharing = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      if (!orgId) return false;
      setIsSaving(true);
      const previous = shareResidents;
      setShareResidents(enabled);
      try {
        const { error } = await supabase
          .from("organizations")
          .update({ share_residents: enabled })
          .eq("id", orgId);
        if (error) {
          console.warn("[FB-DEBUG] setSharing failed:", error.message);
          setShareResidents(previous);
          return false;
        }
        return true;
      } catch (e) {
        console.warn("[FB-DEBUG] setSharing threw:", e);
        setShareResidents(previous);
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [orgId, shareResidents]
  );

  return { shareResidents, isSaving, setSharing };
}
