import { useState, useEffect, useRef, useCallback, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Building2, ArrowRight, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { upsertUserRole } from "@/lib/userRole";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { captureReferralFromUrl } from "@/lib/referralCapture";
import { OrgCelebration } from "@/features/pro/onboarding/OrgCelebration";
import { motion } from "motion/react";

/** Matches the CHECK constraint on org_memberships.role (migrations 63a/63b). */
const DIRECTOR_ROLE = "b2b_director";
const MAX_NAME_LENGTH = 80;

/**
 * Org creation — the first screen of FreeBrain Pro onboarding.
 *
 * One submit writes, in order:
 *   1. `organizations`          (RLS requires created_by = auth.uid())
 *   2. `org_memberships`        director row — scopes all Pro data via org_id
 *   3. `user_roles`             app-wide role signal (docs/ROLES.md §1), so
 *                               ProGuard and the Pro nav actually activate
 *
 * Failure handling is deliberate:
 *   - membership fails → the org row is deleted, so a retry can never leave
 *     an orphan org or a duplicate (the test criterion is exactly ONE row)
 *   - role fails → error shown, and the retry takes the "org already exists"
 *     path, which re-attempts the role write before redirecting (self-healing)
 *
 * Not gated by ProGuard: a first-time director has no Pro role yet — that
 * role is created here. `/pro/account/setup` therefore sits on ProtectedRoute
 * while `/pro/account` is behind ProGuard (App.tsx).
 */
export function OrgCreation() {
  const { t } = useTranslation();
  const { user, refreshRole } = useAuth();
  const navigate = useNavigate();
  const { org, isLoading: isResolvingOrg } = useCurrentOrg();

  const [facilityName, setFacilityName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const didRepairRef = useRef(false);
  const navTimerRef = useRef<number | null>(null);

  // Never navigate on an unmounted timer (user closes the tab mid-confetti).
  useEffect(
    () => () => {
      if (navTimerRef.current) window.clearTimeout(navTimerRef.current);
    },
    []
  );

  // Referral capture (Phase 4): a magic-link landing carries ?ref= in the
  // URL when the claim happened on another device/browser — persist it so
  // checkout attribution (pendingReferral) survives either way.
  useEffect(() => {
    captureReferralFromUrl();
  }, []);

  const trimmedName = facilityName.trim();
  const canSubmit = !!user && !!trimmedName && !isSubmitting && !isResolvingOrg;

  /**
   * The "org already exists" path: grant the role, refresh it into context,
   * move on. Exposed separately from handleSubmit because it also runs
   * automatically on mount — a director who already has an org must never be
   * asked to create one, and the role write must not depend on them typing a
   * facility name first (it silently never ran, leaving `user_roles` without
   * its `b2b_director` row).
   */
  const repairRole = useCallback(async () => {
    if (!user || !org) return;
    setErrorMessage(null);
    setIsRepairing(true);
    try {
      await upsertUserRole(user.id, DIRECTOR_ROLE);
      // ProGuard reads `userRole` out of context — without this refresh a
      // director whose role just changed bounces straight back here.
      await refreshRole();
      navigate("/pro/account", { replace: true });
    } catch (err) {
      console.warn("[FB-DEBUG] OrgCreation role repair failed:", (err as Error).message);
      setErrorMessage((err as Error).message);
    } finally {
      setIsRepairing(false);
    }
  }, [user, org, refreshRole, navigate]);

  useEffect(() => {
    if (isResolvingOrg || !org || didRepairRef.current) return;
    didRepairRef.current = true;
    void repairRole();
  }, [isResolvingOrg, org, repairRole]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || !user) return;

    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      // Already have an org? Never create a second — repair the role and move on.
      if (org) {
        didRepairRef.current = true;
        await repairRole();
        return;
      }

      const { data: createdOrg, error: orgError } = await (supabase
        .from("organizations") as any)
        .insert({ name: trimmedName, created_by: user.id })
        .select("id")
        .single();
      if (orgError) throw new Error(orgError.message);

      const { error: membershipError } = await (supabase
        .from("org_memberships") as any)
        .insert({
          org_id: createdOrg.id,
          user_id: user.id,
          role: DIRECTOR_ROLE,
          status: "active",
        });
      if (membershipError) {
        await (supabase.from("organizations") as any).delete().eq("id", createdOrg.id);
        throw new Error(membershipError.message);
      }

      await upsertUserRole(user.id, DIRECTOR_ROLE);
      // ProGuard reads `userRole` out of context — without this refresh a
      // director whose role just changed bounces straight back here.
      await refreshRole();
      // Confetti first, dashboard next (plan 2.6): the celebration is visible
      // for a beat, then the timer navigates — fired from this event handler
      // exactly once per created org.
      setShowCelebration(true);
      navTimerRef.current = window.setTimeout(() => navigate("/pro/account"), 1500);
    } catch (err) {
      // Fail loud: without this the UI shows the message but the console stays
      // empty, which made the step-2.1 "nothing in console" report unanswerable.
      console.warn("[FB-DEBUG] OrgCreation failed:", (err as Error).message);
      setErrorMessage((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // An org already exists → there is nothing to create. Show the redirect
  // (or a retry if the role write failed) instead of an empty create form,
  // which read as "your org was not detected".
  if (org) {
    return (
      <div className="mx-auto max-w-lg space-y-6 pb-20">
        <div className="flex items-center gap-3">
          <Building2 className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-heading font-bold">
              {t("proOrg.existingTitle", "Your organization")}
            </h1>
            <p className="text-muted-foreground">{org.name}</p>
          </div>
        </div>

        <Card>
          <CardContent className="pt-6 space-y-4">
            {errorMessage ? (
              <>
                <p
                  id="org-create-error"
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  {t("proOrg.errorPrefix", "Could not create organization:")} {errorMessage}
                </p>
                <Button
                  type="button"
                  onClick={() => void repairRole()}
                  disabled={isRepairing}
                  className="w-full gap-2"
                >
                  {isRepairing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
                  {t("proOrg.retry", "Try again")}
                </Button>
              </>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("proOrg.openingExisting", "You already have an organization — opening your dashboard…")}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <motion.div
      className="mx-auto max-w-lg space-y-6 pb-20"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
    >
      <div className="flex items-center gap-3">
        <Building2 className="h-8 w-8 text-primary" />
        <div>
          <h1 className="text-3xl font-heading font-bold">
            {t("proOrg.title", "Create your organization")}
          </h1>
          <p className="text-muted-foreground">
            {t("proOrg.subtitle", "FreeBrain Pro starts with your facility.")}
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="facility-name">{t("proOrg.nameLabel", "Facility name")}</Label>
              <Input
                id="facility-name"
                value={facilityName}
                onChange={(event) => setFacilityName(event.target.value)}
                placeholder={t("proOrg.namePlaceholder", "e.g. Sunrise Care Home")}
                maxLength={MAX_NAME_LENGTH}
                autoComplete="organization"
                disabled={isSubmitting}
                aria-describedby={errorMessage ? "org-create-error" : undefined}
              />
            </div>

            {errorMessage && (
              <p
                id="org-create-error"
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {t("proOrg.errorPrefix", "Could not create organization:")} {errorMessage}
              </p>
            )}

            <Button type="submit" disabled={!canSubmit} className="w-full gap-2">
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {t("proOrg.submit", "Create organization")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {showCelebration && <OrgCelebration />}
    </motion.div>
  );
}
