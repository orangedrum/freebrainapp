import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router-dom";
import { motion, type MotionProps } from "motion/react";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BrainFactLoader } from "@/components/shared/BrainFactLoader";
import { BrainAvatar } from "@/components/shared/BrainAvatar";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { hasSeenB2bWelcome } from "@/features/pro/onboarding/b2bWelcomeFlag";
import { FacultyInvite } from "@/features/pro/org/FacultyInvite";
import { useOrgResidents } from "@/features/pro/residents/useOrgResidents";
import { useOrgCheckins } from "@/features/pro/checkin/useOrgCheckins";
import { ResidentsSection } from "@/features/pro/dashboard/ResidentsSection";
import { PointsSummaryCard } from "@/features/pro/dashboard/PointsSummaryCard";
import { StaffLeaderboardCard } from "@/features/pro/dashboard/StaffLeaderboardCard";
import { ResidentLeaderboardCard } from "@/features/pro/dashboard/ResidentLeaderboardCard";
import { buildResidentLeaderboard } from "@/features/pro/checkin/residentLeaderboard";
import { ProxyCheckIn } from "@/features/pro/checkin/ProxyCheckIn";
import { OrgMembers } from "@/features/pro/org/OrgMembers";
import { ResidentSharingToggle } from "@/features/pro/org/ResidentSharingToggle";
import { SubscribeSection } from "@/features/pro/stripe/SubscribeSection";

/**
 * Staggered spring entrance for dashboard sections (plan 2.6 Motion).
 * Typed as MotionProps so the spring `type` literal never widens.
 */
const sectionEnter = (index: number): MotionProps => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { type: "spring", stiffness: 260, damping: 26, delay: index * 0.07 },
});

/**
 * Pro dashboard — the landing screen after org creation (`/pro/account`).
 *
 * Composes Phase 2's core surfaces: org header with the BrainAvatar (2.1 +
 * 2.6 — awake once any resident checked in today), points summary + staff
 * points leaderboard (2.8) + resident roster with today's status (2.4),
 * add-resident form (2.3, inside ResidentsSection), proxy check-in (2.5),
 * seat invites (2.2) and the director's resident-sharing switch (5.4).
 * Sections spring in staggered (Motion). Data hooks live in their feature
 * folders — this file holds no query logic.
 *
 * Gated by ProGuard (a `b2b_*` role, or Platform Admin) — see App.tsx.
 * Subscription-status gating activates in Phase 4 (billing wiring).
 */
export function ProDashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { org, isLoading } = useCurrentOrg();
  const { residents, isLoading: isLoadingResidents, addResident } = useOrgResidents(
    org?.id ?? null
  );
  const {
    totalPoints,
    myPoints,
    checkinCount,
    checkedInTodayIds,
    staffLeaderboard,
    checkins,
    recordCheckIn,
  } = useOrgCheckins(org?.id ?? null);

  if (isLoading && !org) {
    return <BrainFactLoader isLoading={isLoading} />;
  }

  // A Pro member who has never seen the welcome gets it before the dashboard —
  // the automatic half of the flow (ProJoin is the other, for fresh invites).
  if (user && !hasSeenB2bWelcome(user.id)) {
    return <Navigate to="/pro/account/welcome" replace />;
  }

  if (!org) {
    return (
      <div className="mx-auto max-w-lg space-y-4 pb-20 text-center">
        <h1 className="text-3xl font-heading font-bold">
          {t("proDash.noOrg", "You don't have an organization yet.")}
        </h1>
        <Button asChild className="gap-2">
          <Link to="/pro/account/setup">
            {t("proDash.createCta", "Create organization")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
        <LegacyProLink />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      <motion.div {...sectionEnter(0)} className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrainAvatar
            state={checkedInTodayIds.size > 0 ? "awake" : "sleeping"}
            accessories={["glasses-round", "crown"]}
            size={56}
          />
          <div>
            <h1 className="text-3xl font-heading font-bold">{org.name}</h1>
            <Badge variant="secondary" className="mt-1">
              {t(`roles.${org.role}`, org.role)}
            </Badge>
          </div>
        </div>
        <LegacyProLink />
      </motion.div>

      <motion.div {...sectionEnter(1)}>
        <PointsSummaryCard
          totalPoints={totalPoints}
          checkinCount={checkinCount}
          myPoints={myPoints}
        />
      </motion.div>

      {/* Residents ranked by check-in days (companion to the staff ranking). */}
      <motion.div {...sectionEnter(2)}>
        <ResidentLeaderboardCard
          entries={buildResidentLeaderboard(
            checkins,
            residents.map((resident) => ({
              id: resident.id,
              display_name: resident.display_name,
            }))
          )}
        />
      </motion.div>

      {/* Staff ranking by points recorded (2.8) — hidden until someone records. */}
      <motion.div {...sectionEnter(3)}>
        <StaffLeaderboardCard entries={staffLeaderboard} />
      </motion.div>

      <motion.div {...sectionEnter(4)}>
        <ResidentsSection
          residents={residents}
          isLoading={isLoadingResidents}
          checkedInTodayIds={checkedInTodayIds}
          onAdd={addResident}
        />
      </motion.div>

      <motion.div {...sectionEnter(5)}>
        <ProxyCheckIn residents={residents} recordCheckIn={recordCheckIn} />
      </motion.div>

      {/* Seat invites (step 2.2) + the seat list with removal (ROLES.md §3)
          — both director-only; FacultyInvite/OrgMembers render null otherwise. */}
      <motion.div {...sectionEnter(6)}>
        <FacultyInvite />
      </motion.div>

      <motion.div {...sectionEnter(7)}>
        <OrgMembers />
      </motion.div>

      {/* Director-only public/private sharing switch (5.4) — null otherwise. */}
      <motion.div {...sectionEnter(8)}>
        <ResidentSharingToggle />
      </motion.div>

      {/* Billing (Phase 4) — flag-gated + director-only; null otherwise. */}
      <motion.div {...sectionEnter(9)}>
        <SubscribeSection />
      </motion.div>
    </div>
  );
}

/**
 * Bridge back to the legacy BrainLover Pro dashboard at `/pro` (roster,
 * facility overview, sub-accounts). Role `pro` now lands on `/pro/account`,
 * so without this link those screens would only be reachable by URL.
 */
function LegacyProLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/pro"
      className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
    >
      {t("proDash.legacyLink", "Go to Pro dashboard")}
    </Link>
  );
}
