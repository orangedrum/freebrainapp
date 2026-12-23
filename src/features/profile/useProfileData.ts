import { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase, safeSupabaseQuery } from "@/lib/supabase";
import { getWellnessParams, setWellnessParams } from "@/lib/symptomStorage";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";
import { isDevBypassUser } from "@/lib/devBypass";
import { isCaregiverRole } from "@/lib/roles";
import { fetchVisibleCareLists } from "@/lib/orgScope";
export interface ProfileData {
  display_name: string;
  avatar_url: string;
  location: string;
  diagnosis_story: string;
  favorite_movements: string[];
  symptoms: string[];
  wearable_connected: boolean;
  share_consent: boolean;
  locale: string;
  deletion_scheduled_at: string | null;
  caregiver_type: string;
}

const DEFAULT_PROFILE: ProfileData = {
  display_name: "",
  avatar_url: "",
  location: "",
  diagnosis_story: "",
  favorite_movements: [],
  symptoms: [],
  wearable_connected: false,
  share_consent: false,
  locale: "en",
  deletion_scheduled_at: null,
  caregiver_type: "",
};

/** A `team_members` row — only team_id is read. */
interface TeamMemberRow {
  team_id: string;
}

/** A `teams` row — only id is read (leave-team guard + delete target). */
interface TeamRow {
  id: string;
  name?: string;
}

/**
 * One linked person — the shape shared by BOTH perspectives: a caregiver's
 * linked FreeBrainer (`patient_id`) and a FreeBrainer's linked BrainLover
 * (`caregiver_id`). `profiles` is the name/display resolution blob.
 */
export interface LinkedPerson {
  patient_id?: string;
  caregiver_id?: string;
  profiles?: {
    display_name?: string;
    deletion_scheduled_at?: string | null;
    share_consent?: boolean;
  };
}

/**
 * Centralized profile data hook — all data fetching, state, and mutations
 * for the Profile page. Extracted from the 567-line Profile.tsx monolith.
 *
 * Two-tier architecture:
 *   - Tier 1 (localStorage): symptoms / wellness params (HIPAA)
 *   - Tier 2 (Supabase): profile, team, caregiver links
 */
export function useProfileData() {
  const { user, isTestingMode, userRole } = useAuth();
  const { toast } = useToast();
  const { i18n, t } = useTranslation();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [profile, setProfile] = useState<ProfileData>(DEFAULT_PROFILE);
  const [team, setTeam] = useState<TeamRow | null>(null);
  const [caregivers, setCaregivers] = useState<LinkedPerson[]>([]);
  const [selectedPatientForTeam, setSelectedPatientForTeam] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Me/Them perspective: consumer caregiver roles + all Pro b2b_* roles —
  // org members manage every resident of their org (docs/PRO_B2B_PLAN.md;
  // single list in lib/roles.ts so the b2b_* roles can't be missed again).
  const isCaregiver = isCaregiverRole(userRole);

  // ── Team fetch ──────────────────────────────────────────────
  const fetchTeam = useCallback(async (userId: string) => {
    if (!userId) {
      setTeam(null);
      return;
    }
    try {
      const { data: teamMemberData } = await safeSupabaseQuery<TeamMemberRow>(() =>
        supabase
          .from("team_members")
          .select("team_id")
          .eq("user_id", userId)
          .maybeSingle()
      );

      if (teamMemberData && teamMemberData.team_id) {
        const teamId = teamMemberData.team_id;
        const { data: teamData } = await safeSupabaseQuery<TeamRow>(() =>
          supabase
            .from("teams")
            .select("*")
            .eq("id", teamId)
            .maybeSingle()
        );

        if (teamData) {
          setTeam(teamData);
          localStorage.setItem(`dev_team_${userId}`, JSON.stringify(teamData));
          return;
        }
      }

      const userTeamCache = localStorage.getItem(`user_team_${userId}`);
      if (userTeamCache) {
        try {
          const parsed = JSON.parse(userTeamCache);
          const { data: teamData } = await supabase.from("teams").select("*").eq("id", parsed.team_id).maybeSingle();
          if (teamData) {
            setTeam(teamData);
            return;
          }
        } catch (e) { /* corrupt user_team cache — fall through */ }
      }

      const cachedTeam = localStorage.getItem(`dev_team_${userId}`);
      if (cachedTeam) {
        try {
          setTeam(JSON.parse(cachedTeam));
          return;
        } catch (e) { /* corrupt dev_team cache — fall through */ }
      }

      setTeam(null);
    } catch (err) {
      console.warn("Error fetching team:", err);
      const cachedTeam = localStorage.getItem(`dev_team_${userId}`);
      if (cachedTeam) {
        try { setTeam(JSON.parse(cachedTeam)); return; } catch (e) { /* corrupt cache — fall through */ }
      }
      setTeam(null);
    }
  }, []);

  // ── Full profile fetch ─────────────────────────────────────
  const fetchProfileData = useCallback(async () => {
    if (!user) return;
    try {
      setIsLoading(true);

      // ── Dev-bypass: skip Supabase, load from localStorage ──
      // ── Dev-bypass: skip Supabase, load from localStorage ──
      // The mock client handles data queries, but for the profile page
      // we still need to set up the dev admin profile + caregivers from
      // localStorage since the mock tables may not have all the data.
      if (isDevBypassUser(user.id)) {
        const fetchedSymptoms = getWellnessParams(user.id);
        setProfile({
          ...DEFAULT_PROFILE,
          display_name: "Dev Admin",
          avatar_url: "",
          symptoms: fetchedSymptoms,
        });
        setTeam(null);

        const cachedLinks = localStorage.getItem(`dev_caregiver_links_${user.id}`);
        if (cachedLinks) {
          try {
            const parsed = JSON.parse(cachedLinks);
            const devCaregivers = parsed.map((l) => {
              const pid = l.patient_id;
              const profileRaw = localStorage.getItem(`dev_patient_profile_${pid}`);
              let display_name = "FreeBrainer";
              let deletion_scheduled_at: string | null = null;
              let share_consent = false;
              if (profileRaw) {
                try {
                  const parsedProfile = JSON.parse(profileRaw);
                  display_name = parsedProfile.display_name || display_name;
                  deletion_scheduled_at = parsedProfile.deletion_scheduled_at || null;
                  share_consent = parsedProfile.share_consent || false;
                } catch (e) { /* corrupt dev patient profile — keep defaults */ }
              }
              return {
                patient_id: pid,
                profiles: { display_name, deletion_scheduled_at, share_consent },
              };
            });
            setCaregivers(devCaregivers);
          } catch (e) { setCaregivers([]); }
        } else {
          setCaregivers([]);
        }
        setIsLoading(false);
        return;
      }
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", user.id)
        .single();

      if (profileError && profileError.code !== "PGRST116") throw profileError;

      // ── Tier 1: Read wellness params from localStorage (HIPAA) ──
      const fetchedSymptoms = getWellnessParams(user.id);

      if (profileData) {
        const p = profileData;
        setProfile({
          display_name: p.display_name || "",
          avatar_url: p.avatar_url || "",
          location: p.location || "",
          diagnosis_story: p.diagnosis_story || "",
          favorite_movements: p.favorite_movements || [],
          symptoms: fetchedSymptoms,
          wearable_connected: p.wearable_connected || false,
          share_consent: p.share_consent || false,
          locale: p.locale || "en",
          deletion_scheduled_at: p.deletion_scheduled_at || null,
          caregiver_type: p.caregiver_type || "",
        });

        const dbLocale = p.locale;
        if (dbLocale && !sessionStorage.getItem("lang_user_set")) {
          const cachedLang = (localStorage.getItem("i18nextLng") || "en").split("-")[0];
          if (dbLocale !== cachedLang) {
            i18n.changeLanguage(dbLocale);
          }
        }
      }

      if (isCaregiver) {
        let patientLinks: LinkedPerson[] = [];

        // ── Managed freebrainers FIRST for name resolution: personal rows
        //    UNION the user's whole org (orgScope) so every org member sees
        //    every org resident in the Them tab, not just their own. ──
        const { managedFreebrainers: managedFbs, caregiverLinks: rawLinks } =
          await fetchVisibleCareLists(
            user.id,
            "id, display_name, deletion_scheduled_at",
            "patient_id"
          );

        const managedMap: Record<string, { display_name?: string; deletion_scheduled_at?: string | null }> = {};
        managedFbs.forEach((m) => {
          managedMap[m.id] = {
            display_name: m.display_name,
            deletion_scheduled_at: m.deletion_scheduled_at || null,
          };
        });

        if (rawLinks.length > 0) {
          const patientIds = rawLinks.map((l) => l.patient_id);
          const { data: patientProfiles } = await supabase
            .from("profiles")
            .select("user_id, display_name, deletion_scheduled_at")
            .in("user_id", patientIds);

          patientLinks = rawLinks.map((link) => {
            const prof = patientProfiles?.find((p) => p.user_id === link.patient_id);
            const managed = managedMap[link.patient_id];
            // Use profiles row first, fall back to managed_freebrainers row
            return {
              patient_id: link.patient_id,
              profiles: prof || {
                display_name: managed?.display_name || "FreeBrainer",
                deletion_scheduled_at: managed?.deletion_scheduled_at || null,
              },
            };
          });
        }

        // Add any managed freebrainers not already in caregiver_links
        Object.entries(managedMap).forEach(([id, m]) => {
          if (!patientLinks.some((p) => p.patient_id === id)) {
            patientLinks.push({
              patient_id: id,
              profiles: { display_name: m.display_name || "FreeBrainer", deletion_scheduled_at: m.deletion_scheduled_at || null },
            });
          }
        });

        if (patientLinks.length === 0) {
          const cachedLinks = localStorage.getItem(`dev_caregiver_links_${user.id}`);
          if (cachedLinks) {
            try { patientLinks = JSON.parse(cachedLinks); } catch (e) { /* corrupt cache — keep empty list */ }
          }
        } else {
          localStorage.setItem(`dev_caregiver_links_${user.id}`, JSON.stringify(patientLinks));
        }

        if (patientLinks && patientLinks.length > 0) {
          setCaregivers(patientLinks);
          const firstPatientId = patientLinks[0].patient_id;
          setSelectedPatientForTeam(firstPatientId);
          await fetchTeam(firstPatientId);
        } else {
          setCaregivers([]);
          await fetchTeam(user.id);
        }
      } else {
        let caregiverLinks: LinkedPerson[] = [];
        const { data: rawLinks } = await supabase
          .from("caregiver_links")
          .select("caregiver_id")
          .eq("patient_id", user.id);

        if (rawLinks && rawLinks.length > 0) {
          const caregiverIds = rawLinks.map((l) => l.caregiver_id);
          const { data: caregiverProfiles } = await supabase
            .from("profiles")
            .select("user_id, display_name")
            .in("user_id", caregiverIds);

          caregiverLinks = rawLinks.map((link) => {
            const prof = caregiverProfiles?.find((p) => p.user_id === link.caregiver_id);
            return {
              caregiver_id: link.caregiver_id,
              profiles: prof || { display_name: "BrainLover Caregiver" },
            };
          });
        }

        if (caregiverLinks.length === 0) {
          const cachedLinks = localStorage.getItem(`dev_patient_links_${user.id}`);
          if (cachedLinks) {
            try { caregiverLinks = JSON.parse(cachedLinks); } catch (e) { /* corrupt cache — keep empty list */ }
          }
        } else {
          localStorage.setItem(`dev_patient_links_${user.id}`, JSON.stringify(caregiverLinks));
        }

        if (caregiverLinks) {
          setCaregivers(caregiverLinks);
        }
        await fetchTeam(user.id);
      }
    } catch (error) {
      console.error("Error fetching profile:", error);
    } finally {
      setIsLoading(false);
    }
  }, [user, isCaregiver, fetchTeam, i18n]);

  // ── Save profile ────────────────────────────────────────────
  const saveProfile = useCallback(async () => {
    if (!user) return;
    try {
      setIsSaving(true);

      // ── Dev-bypass: save to localStorage only ──
      if (isDevBypassUser(user.id)) {
        setWellnessParams(user.id, profile.symptoms);
        toast({
          title: t("profile.savedTitle", "Profile updated"),
          description: t("profile.savedDesc", "Your profile has been successfully saved."),
        });
        return;
      }
      const { error } = await supabase
        .from("profiles")
        .upsert({
          user_id: user.id,
          display_name: profile.display_name,
          avatar_url: profile.avatar_url,
          location: profile.location,
          diagnosis_story: profile.diagnosis_story,
          favorite_movements: profile.favorite_movements,
          wearable_connected: profile.wearable_connected,
          share_consent: profile.share_consent,
          locale: profile.locale,
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });

      if (error) throw error;

      // ── Tier 1: Save wellness params to localStorage (HIPAA) ──
      setWellnessParams(user.id, profile.symptoms);

      toast({
        title: t("profile.savedTitle", "Profile updated"),
        description: t("profile.savedDesc", "Your profile has been successfully saved."),
      });
    } catch (error) {
      toast({
        title: t("profile.errorTitle", "Error saving profile"),
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  }, [user, profile, toast, t]);

  // ── Photo upload ────────────────────────────────────────────
  const handlePhotoUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const MAX_WIDTH = 300;
          const MAX_HEIGHT = 300;
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
          } else {
            if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
          setProfile((prev) => ({ ...prev, avatar_url: dataUrl }));
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    } catch (error) {
      toast({ title: t("profile.uploadFailed", "Upload failed"), description: error.message, variant: "destructive" });
    }
  }, [toast, t]);

  // ── Leave team ──────────────────────────────────────────────
  const handleLeaveTeam = useCallback(async () => {
    if (!team || !user) return;
    const targetUserId = isCaregiver ? selectedPatientForTeam : user.id;
    if (!targetUserId) return;
    try {
      const { error } = await supabase
        .from("team_members")
        .delete()
        .eq("user_id", targetUserId)
        .eq("team_id", team.id);

      if (error) throw error;

      const { count } = await supabase
        .from("team_members")
        .select("*", { count: "exact", head: true })
        .eq("team_id", team.id);

      if (count === 0) {
        await supabase.from("teams").delete().eq("id", team.id);
      }

      localStorage.removeItem(`dev_team_${targetUserId}`);
      setTeam(null);
      toast({
        title: t("profile.teamLeftTitle", "Team left"),
        description: t("profile.teamLeftDesc", "You have left the team. Empty teams automatically dissolve."),
      });
    } catch (error) {
      toast({ title: t("profile.errorLeavingTeam", "Error leaving team"), description: error.message, variant: "destructive" });
    }
  }, [team, user, isCaregiver, selectedPatientForTeam, toast, t]);

  // ── Remove link ─────────────────────────────────────────────
  const handleRemoveLink = useCallback(async (idToRemove: string, isLastPatient: boolean) => {
    if (!user) return;
    try {
      if (isCaregiver) {
        await supabase
          .from("caregiver_links")
          .delete()
          .eq("caregiver_id", user.id)
          .eq("patient_id", idToRemove);

        const updated = caregivers.filter((c) => c.patient_id !== idToRemove);
        setCaregivers(updated);
        localStorage.setItem(`dev_caregiver_links_${user.id}`, JSON.stringify(updated));

        if (updated.length > 0) {
          const nextId = updated[0].patient_id;
          setSelectedPatientForTeam(nextId);
          fetchTeam(nextId);
        } else {
          setSelectedPatientForTeam(null);
          setTeam(null);
        }

        if (isLastPatient) {
          const scheduledAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
          await supabase
            .from("profiles")
            .update({ deletion_scheduled_at: scheduledAt })
            .eq("user_id", user.id);

          setProfile((prev) => ({ ...prev, deletion_scheduled_at: scheduledAt }));
          localStorage.setItem(`dev_deletion_scheduled_${user.id}`, scheduledAt);

          toast({
            title: t("profile.freeBrainerRemoved48hr", "FreeBrainer Removed & 48hr Warning Triggered"),
            description: t("profile.freeBrainerRemoved48hrDesc", "You have 48 hours to link another FreeBrainer before your account is scheduled for deletion."),
            variant: "destructive",
          });
        } else {
          toast({
            title: t("profile.freeBrainerRemoved", "FreeBrainer Removed"),
            description: t("profile.freeBrainerRemovedDesc", "The FreeBrainer has been unlinked from your profile."),
          });
        }
      } else {
        await supabase
          .from("caregiver_links")
          .delete()
          .eq("patient_id", user.id)
          .eq("caregiver_id", idToRemove);

        const updated = caregivers.filter((c) => c.caregiver_id !== idToRemove);
        setCaregivers(updated);
        localStorage.setItem(`dev_patient_links_${user.id}`, JSON.stringify(updated));

        toast({
          title: t("profile.brainLoverRemoved", "BrainLover Removed"),
          description: t("profile.brainLoverRemovedDesc", "BrainLover link has been removed. You can invite another BrainLover at any time."),
        });
      }
    } catch (err) {
      toast({
        title: t("profile.failedRemoveLink", "Failed to remove link"),
        description: err.message,
        variant: "destructive",
      });
    }
  }, [user, isCaregiver, caregivers, fetchTeam, toast, t]);

  // ── Initial load + team event listener ─────────────────────
  useEffect(() => {
    if (user) {
      fetchProfileData();
    }

    const handleTeamUpdate = (e: CustomEvent) => {
      if (e.detail) setTeam(e.detail);
    };
    window.addEventListener("team_updated", handleTeamUpdate);
    return () => window.removeEventListener("team_updated", handleTeamUpdate);
  }, [user, isTestingMode, userRole, fetchProfileData]);

  return {
    // state
    isLoading,
    isSaving,
    profile,
    setProfile,
    team,
    setTeam,
    caregivers,
    setCaregivers,
    selectedPatientForTeam,
    setSelectedPatientForTeam,
    fileInputRef,
    isCaregiver,
    // actions
    fetchProfileData,
    fetchTeam,
    saveProfile,
    handlePhotoUpload,
    handleLeaveTeam,
    handleRemoveLink,
  };
}
