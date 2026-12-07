import { useState } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { isDevBypassUser, clearDevCheckIn, isDevBypassMode, seedMockTables } from "@/lib/devBypass";

/**
 * Wipe localStorage, service workers, and Cache Storage, then hard-reload.
 *
 * The PWA's `autoUpdate` service worker can keep serving a stale precache;
 * this forces every client onto the newest bundle. Used by the Role Testing
 * view as a deliberate "push the latest build to everyone" lever.
 */
export async function clearAllCachesAndReload(): Promise<void> {
  localStorage.clear();

  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((reg) => reg.unregister()));
  }

  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }

  window.location.reload();
}

/**
 * QA tools behind the Role Testing view (/role-testing).
 *
 * `resetCheckIn` runs one code path and branches only on data source: the
 * dev-bypass mock (localStorage) for proxied roles, the real `daily_checkins`
 * row otherwise. Toast copy is shared so both branches report identically.
 */
export function useRoleTestingTools() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [isResetting, setIsResetting] = useState(false);

  const confirmReset = () =>
    toast({
      title: t("checkin.resetTitle", "Check-in reset"),
      description: t("checkin.resetDesc", "You can now check in again."),
    });

  const resetCheckIn = async () => {
    if (!user) return;
    const today = format(new Date(), "yyyy-MM-dd");

    if (isDevBypassUser(user.id) || isDevBypassMode()) {
      // Dev-bypass: clear the admin's own marker, every mock patient marker
      // for today, and the mock table so the dashboard re-reads fresh.
      clearDevCheckIn();
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith("fb_mock_checkin_") && key.endsWith(today)) {
          localStorage.removeItem(key);
        }
      });
      localStorage.removeItem("dev_table_daily_checkins");
      seedMockTables();
      confirmReset();
      return;
    }

    setIsResetting(true);
    try {
      await (supabase.from("daily_checkins") as any)
        .delete()
        .eq("user_id", user.id)
        .eq("checkin_date", today);
      confirmReset();
    } catch (err: any) {
      toast({
        title: t("checkin.resetError", "Error resetting"),
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsResetting(false);
    }
  };

  return { isResetting, resetCheckIn };
}
