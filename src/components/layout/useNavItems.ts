import { useTranslation } from "react-i18next";
import { Activity, Building2, LayoutDashboard, Heart, ScrollText, User, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

/** One entry in the sidebar / bottom navigation. */
export interface NavItem {
  name: string;
  path: string;
  icon: LucideIcon;
}

export interface NavState {
  navItems: NavItem[];
  /** FreeBrainer surfaces only — also gates the "love" badge. */
  isFreeBrainer: boolean;
  /** BrainLover surfaces only — also gates the "support" badge. */
  isPureBrainLover: boolean;
}

/**
 * Which navigation the current role gets.
 *
 * One place decides this for BOTH the sidebar and the bottom bar, so the two
 * can never disagree (they used to be duplicated inline, and the B2B roles
 * fell through to the FreeBrainer set — a director had no way to reach
 * `/pro/account` other than typing the URL).
 *
 * FreeBrain Pro (`b2b_*`) gets org surfaces: the dashboard holds the
 * organization, residents and seat invites; `/pro` is the legacy roster the
 * dashboard bridges to.
 */
export function useNavItems(): NavState {
  const { t } = useTranslation();
  const { userRole } = useAuth();

  const isPro = userRole === "pro";
  const isPureBrainLover = userRole === "brainlover" || userRole === "caregiver";
  const isB2b = !!userRole && userRole.startsWith("b2b_");
  const isFreeBrainer = !isPro && !isPureBrainLover && !isB2b;

  const navItems: NavItem[] = isB2b
    ? [
        // ONE dashboard view. The legacy facility screens stay reachable from
        // the link inside the dashboard — they are not a second destination.
        { name: t("nav.dashboard", "Dashboard"), path: "/pro/account", icon: Building2 },
        { name: t("nav.profile", "Me"), path: "/profile", icon: User },
      ]
    : isPro
      ? [
          { name: t("nav.pro", "Professional Dashboard"), path: "/pro", icon: Activity },
          { name: t("nav.wall", "Wall"), path: "/community", icon: Users },
          { name: t("nav.profile", "Me"), path: "/profile", icon: User },
        ]
      : isPureBrainLover
        ? [
            { name: t("nav.blHome", "Home"), path: "/caregiver", icon: Activity },
            { name: t("nav.blTracking", "Tracking"), path: "/updates", icon: ScrollText },
            { name: t("nav.blProfile", "Profiles"), path: "/profile", icon: User },
          ]
        : [
            { name: t("nav.dashboard", "Dashboard"), path: "/overview", icon: LayoutDashboard },
            { name: t("nav.love", "Love"), path: "/support", icon: Heart },
            { name: t("nav.wall", "Wall"), path: "/community", icon: Users },
            { name: t("nav.profile", "Me"), path: "/profile", icon: User },
          ];

  return { navItems, isFreeBrainer, isPureBrainLover };
}
