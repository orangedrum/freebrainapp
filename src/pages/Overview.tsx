/**
 * Overview — FreeBrainer dashboard.
 *
 * Layout (top to bottom):
 *  1. "My Journey" title
 *  2. 50/50 grid: Virtual Sessions (left) | StreakRatioCard (right)
 *  3. TabbedLeaderboardSection (streak + score cards, then Me/My Team tabs)
 *  4. InsightsChartSection ("Aha!" chart)
 *
 * Modals: CheckInModal (opened manually from CheckInCtaCard), Calendly.
 * Banners: InstallBanner, InstallSuccessBanner.
 *
 * Rally Team & SOS CTAs live on the Love page (/support), not here.
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { BrainAvatar } from "@/components/shared/BrainAvatar";

import { VirtualSessionCalendar } from "@/components/shared/VirtualSessionCalendar";
import { CalendlyModal } from "@/components/shared/CalendlyModal";
import { InstallBanner } from "@/components/shared/InstallBanner";
import { InstallSuccessBanner } from "@/components/shared/InstallSuccessBanner";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { InsightsChartSection } from "@/features/freebrainer/InsightsChartSection";
import { StreakRatioCard } from "@/features/freebrainer/StreakRatioCard";
import { TabbedLeaderboardSection } from "@/features/freebrainer/TabbedLeaderboardSection";
import { useOverviewData } from "@/features/freebrainer/useOverviewData";
import { CheckInModal } from "@/features/checkin/CheckInModal";
import { KeepMovingCard } from "@/features/checkin/KeepMovingCard";
import { CheckInCtaCard } from "@/features/freebrainer/CheckInCtaCard";
import { SessionInviteBanner } from "@/components/shared/SessionInviteBanner";
import { useSessionNotifications } from "@/features/sessions/useSessionNotifications";
import { useAuth } from "@/contexts/AuthContext";

export default function Overview() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const pwa = usePWAInstall();
  // Dashboard card layout animation (plan 3.3): springs on layout changes
  // (CTA card ↔ Keep Moving swap, data load), gentle fade-only when the
  // OS reduce-motion setting is on.
  const reduceMotion = useReducedMotion();
  const layoutTransition = reduceMotion
    ? { duration: 0.2 }
    : { type: "spring" as const, stiffness: 320, damping: 32 };
  const { hasCheckedInToday, userTeamId, loading: overviewLoading, refetch: refetchOverview } = useOverviewData();
  const { invites: sessionInvites, markRead: markSessionInviteRead } = useSessionNotifications(user?.id, "freebrainer");
  const [showCalendlyModal, setShowCalendlyModal] = useState(false);
  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  // No auto-open (plan 3.1 Frame 1): check-in is opened manually from
  // CheckInCtaCard below. The flow's own stale-open guard handles the
  // already-checked-in case.

  return (
    <div className="space-y-6 pb-24 text-foreground">
      {/* ── Row 1: "My Journey" title ── */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-heading font-extrabold tracking-tight flex items-center gap-2">
          <span>{t("dashboard.myJourney", "My Journey")}</span>
          <Sparkles className="h-6 w-6 text-gold animate-pulse" />
          {/* BrainAvatar (plan 3.2): awake when checked in today, sleeping
              otherwise. Fixed-size box + CSS float = zero layout shift. */}
          <BrainAvatar state={hasCheckedInToday ? "awake" : "sleeping"} size={44} />
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          {t("dashboard.journeySubtitle", "On-demand movement therapy, insights, and peer encouragement.")}
        </p>
      </div>

      {/* PWA install banners */}
      <InstallSuccessBanner
        justInstalled={pwa.justInstalled}
        onDismiss={pwa.dismissJustInstalled}
      />
      <InstallBanner
        platform={pwa.platform}
        isInstalled={pwa.isInstalled}
        shouldShowBanner={pwa.shouldShowBanner()}
        canInstall={pwa.canInstall}
        userEmail={user?.email || ""}
        onPromptInstall={pwa.promptInstall}
        onDismiss={pwa.markBannerDismissed}
      />



      {/* ── Check-in door (manual, plan 3.1) / Keep Moving (after check-in) ── */}
      {/* Plain-div intermediaries inside each layout wrapper: Motion
          clones direct children to attach measurement refs, and function
          components can't take refs (console ref warnings) — a div can. */}
      <motion.div layout transition={layoutTransition}>
        <div className="min-w-0">
          {!overviewLoading && !hasCheckedInToday && (
            <CheckInCtaCard onOpen={() => setCheckInModalOpen(true)} />
          )}
          {!overviewLoading && hasCheckedInToday && (
            <KeepMovingCard />
          )}
        </div>
      </motion.div>

      {/* ── Row 2: Virtual Sessions (left) | StreakRatioCard (right) — 50/50 ── */}
      <SessionInviteBanner invites={sessionInvites} onDismiss={markSessionInviteRead} />
      <motion.div layout transition={layoutTransition} className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="min-w-0">
          <VirtualSessionCalendar
            freebrainerEmail={user?.email}
            freebrainerName={user?.user_metadata?.full_name || user?.email}
            onSchedule={() => setShowCalendlyModal(true)}
          />
        </div>
        <div className="min-w-0">
          <StreakRatioCard />
        </div>
      </motion.div>

      {/* ── Row 3: Score cards + tabbed Me/My Team leaderboard ── */}
      <motion.div layout transition={layoutTransition}>
        <div className="min-w-0">
          <TabbedLeaderboardSection />
        </div>
      </motion.div>

      {/* ── Row 4: "Aha!" Insights chart ── */}
      <motion.div layout transition={layoutTransition}>
        <div className="min-w-0">
          <InsightsChartSection />
        </div>
      </motion.div>

      {/* ── Modals ── */}
      <CheckInModal
        isOpen={checkInModalOpen}
        onOpenChange={(open) => {
          setCheckInModalOpen(open);
          if (!open) {
            // Refresh so the CTA card swaps to KeepMovingCard after a
            // completed check-in (and back after a non-completing close).
            refetchOverview();
          }
        }}
      />

      <CalendlyModal
        isOpen={showCalendlyModal}
        onClose={() => setShowCalendlyModal(false)}
        prefillEmail={user?.email}
        prefillName={user?.user_metadata?.full_name}
        inviteOptions={{
          teamId: userTeamId,
          freeBrainerId: user?.id,
          showTeamInvite: true,
          showBrainLoverInvite: true,
        }}
      />
    </div>
  );
}
