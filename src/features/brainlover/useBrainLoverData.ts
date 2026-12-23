import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { seedDevCaregiverLinks } from "@/lib/devBypass";
import { fetchVisibleCareLists } from "@/lib/orgScope";
import { getAvatarUrl } from "@/lib/avatar";
import { usePatientCheckInState } from "./usePatientCheckInState";
import type { PatientLink } from "./types";

/** Identity fields read from managed_freebrainers / profiles rows for name resolution. */
interface IdentityRow {
  display_name?: string;
  share_consent?: boolean;
  email?: string;
  avatar_url?: string;
}

export function useBrainLoverData(userId: string | undefined) {
  const [isLoading, setIsLoading] = useState(true);
  const [patients, setPatients] = useState<PatientLink[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>("");
  const [patient, setPatient] = useState<PatientLink | null>(null);
  const [deletionScheduledAt, setDeletionScheduledAt] = useState<string | null>(null);
  const [caregiverType, setCaregiverType] = useState<string>("personal");

  // Check-in / encouragement / boost state for the selected FreeBrainer —
  // extracted to usePatientCheckInState (300-line cap, AGENTS.md §1).
  const {
    hasCheckedInToday,
    todayCheckInDetails,
    hasEncouragedToday,
    setHasEncouragedToday,
    hasBoostedToday,
    setHasBoostedToday,
    encouragementCount,
    setEncouragementCount,
    loadPatientCheckIn,
  } = usePatientCheckInState();

  const loadDashboardData = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    seedDevCaregiverLinks(true);

    try {
      const { data: cp } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (cp) {
        setDeletionScheduledAt(cp.deletion_scheduled_at);
        setCaregiverType(cp.caregiver_type || "personal");
      }

      // ── Managed freebrainers + caregiver links: personal rows UNION the
      //    user's whole org (orgScope) so every org member sees every org
      //    resident, not only rows they created themselves. Fetched FIRST
      //    so we can resolve names for sub-accounts without a `profiles`
      //    row. ──
      const { managedFreebrainers: managedFbs, caregiverLinks: links } =
        await fetchVisibleCareLists(
          userId,
          "id, display_name, share_consent, avatar_url",
          "*"
        );

      const managedMap: Record<string, IdentityRow> = {};
      managedFbs.forEach((m) => {
        managedMap[m.id] = {
          display_name: m.display_name,
          share_consent: m.share_consent,
          avatar_url: m.avatar_url,
        };
      });

      const fetchedPatients: PatientLink[] = [];
      const seenIds = new Set<string>();

      let patientIds: string[] = [];
      if (links.length > 0) {
        patientIds = links.map((l) => l.patient_id);
      } else {
        const cachedLinks = localStorage.getItem(`dev_caregiver_links_${userId}`);
        if (cachedLinks) {
          try {
            const parsed = JSON.parse(cachedLinks);
            if (parsed.length > 0) patientIds = parsed.map((l) => l.patient_id);
          } catch (e) { /* corrupt cache entry — fall through to empty list */ }
        }
      }

      // ── Self-heal for invited BrainLovers ──
      // Pre-verification-era invites could not resolve the patient, so the
      // invitee's onboarding skipped the caregiver_links insert: the dashboard
      // looked empty and proxy check-ins were rejected by RLS/trigger. Recreate
      // the missing link from the invite context (single source of truth) so the
      // FreeBrainer shows up and the check-in write is allowed.
      try {
        const { ensureInvitedCaregiverLink } = await import("@/lib/brainloverInvites");
        const ensured = await ensureInvitedCaregiverLink(userId);
        if (ensured && !patientIds.includes(ensured.patientId)) {
          patientIds.push(ensured.patientId);
        }
      } catch (e) {
        console.warn("[FB-DEBUG] ensureInvitedCaregiverLink on dashboard load (non-fatal):", e);
      }

      if (patientIds.length > 0) {
        const { data: pProfiles } = await supabase
          .from("profiles")
          .select("user_id, display_name, share_consent, email, avatar_url")
          .in("user_id", patientIds);

        // Build a lookup from profiles results
        const profileMap: Record<string, IdentityRow> = {};
        if (pProfiles && pProfiles.length > 0) {
          pProfiles.forEach((p) => { profileMap[p.user_id] = p; });
        }

        // ── For patient IDs not found in profiles, check managed_freebrainers by ID ──
        //    This covers sub-accounts managed by OTHER BrainLovers (invited BLs).
        //    RLS may block this query (only the managed_by user can read), so we
        //    also fall back to the brainlover_invites table.
        const missingIds = patientIds.filter((pid) => !profileMap[pid] && !managedMap[pid]);
        if (missingIds.length > 0) {
          try {
            const { data: managedById } = await supabase
              .from("managed_freebrainers")
              .select("id, display_name, share_consent, avatar_url")
              .in("id", missingIds);
            if (managedById && managedById.length > 0) {
              managedById.forEach((m) => {
                managedMap[m.id] = {
                  display_name: m.display_name,
                  share_consent: m.share_consent,
                  avatar_url: m.avatar_url,
                };
              });
            }
          } catch (e) {
            console.warn("Managed freebrainers by-ID fetch (non-fatal):", e);
          }
        }

        // ── Final fallback: check brainlover_invites table for any patient IDs ──
        //    still unresolved. The invited BL can read this table (RLS allows SELECT
        //    by invitee_email). This gives us patient_name + patient_avatar.
        const stillMissingIds = patientIds.filter((pid) => !profileMap[pid] && !managedMap[pid]);
        if (stillMissingIds.length > 0 && userId) {
          try {
            const { fetchInviteContextByEmail } = await import("@/lib/brainloverInvites");
            // Use the SIGNED-IN user's email (canonical source from auth) to find
            // their invite context. profiles.email is populated only by migration 18's
            // one-time backfill, so it can be NULL for newly onboarded caregivers.
            const { data: authData } = await supabase.auth.getUser();
            const authEmail = authData?.user?.email;
            if (authEmail) {
              const ctx = await fetchInviteContextByEmail(authEmail);
              if (ctx?.patientId && stillMissingIds.includes(ctx.patientId)) {
                managedMap[ctx.patientId] = {
                  display_name: ctx.patientName || undefined,
                  share_consent: false,
                  avatar_url: ctx.patientAvatar || undefined,
                };
              }
            }
          } catch (e) {
            console.warn("Invite context fallback (non-fatal):", e);
          }
        }

        patientIds.forEach((pid) => {
          if (seenIds.has(pid)) return; // dedupe
          seenIds.add(pid);
          const prof = profileMap[pid];
          const managed = managedMap[pid];
          // Skip orphan links whose patient has no identity (no profile, no
          // managed row, no invite context) — they'd surface a check-in target
          // the database validation trigger will reject.
          if (!prof && !managed) {
            console.warn("[FB-DEBUG] Skipping orphan patient link with no identity:", pid);
            return;
          }
          const resolvedName = prof?.display_name || managed?.display_name || "FreeBrainer";
          fetchedPatients.push({
            user_id: pid,
            display_name: resolvedName,
            share_consent: prof?.share_consent || managed?.share_consent || false,
            email: prof?.email || managed?.email || undefined,
            avatar_url: prof?.avatar_url || managed?.avatar_url || getAvatarUrl(resolvedName),
            isManaged: !!managed,
          });
        });
      }

      // Add any managed freebrainers not already in caregiver_links
      Object.entries(managedMap).forEach(([id, m]) => {
        if (seenIds.has(id)) return;
        seenIds.add(id);
        const resolvedName = m.display_name || "Managed FreeBrainer";
        fetchedPatients.push({
          user_id: id,
          display_name: resolvedName,
          share_consent: m.share_consent || false,
          email: m.email || undefined,
          avatar_url: m.avatar_url || getAvatarUrl(resolvedName),
          isManaged: true,
        });
      });

      setPatients(fetchedPatients);

      if (fetchedPatients.length > 0) {
        setSelectedPatientId(fetchedPatients[0].user_id);
        setPatient(fetchedPatients[0]);
        await loadPatientCheckIn(fetchedPatients[0].user_id);
      } else {
        setPatient(null);
      }
    } catch (err) {
      console.error("Error loading caregiver dashboard:", err);
    } finally {
      setIsLoading(false);
    }
  }, [userId, loadPatientCheckIn]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // ── Sync `patient` when the user manually switches FreeBrainer via the selector ──
  // Only react to selectedPatientId changes — NOT patients array changes
  // (patients changes when loadDashboardData runs, which also sets selectedPatientId
  // and patient, so reacting to both causes redundant re-renders).
  useEffect(() => {
    if (selectedPatientId && patients.length > 0) {
      const found = patients.find((p) => p.user_id === selectedPatientId);
      if (found) {
        setPatient(found);
        loadPatientCheckIn(found.user_id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPatientId]);

  return {
    isLoading,
    patients,
    selectedPatientId,
    setSelectedPatientId,
    patient,
    hasCheckedInToday,
    todayCheckInDetails,
    hasEncouragedToday,
    setHasEncouragedToday,
    hasBoostedToday,
    setHasBoostedToday,
    encouragementCount,
    setEncouragementCount,
    deletionScheduledAt,
    caregiverType,
    loadDashboardData,
  };
}
