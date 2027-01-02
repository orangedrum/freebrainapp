import { useCallback, useEffect, useState } from "react";
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase";

/** Aggregated admin stats returned by the admin-stats Edge Function. */
export interface AdminStats {
  usersByRole: { role: string; count: number }[];
  totals: {
    users: number | null;
    profiles: number | null;
    organizations: number | null;
    activeSubscriptions: number | null;
    todayCheckins: number | null;
    managedCheckins: number | null;
  };
  orgs: { id: string; name: string; subscription_status: string; created_at: string }[];
  /** Billing detail (Phase 4) — optional so the UI stays intact until the
   *  extended admin-stats function is redeployed. */
  orgSubscriptions?: {
    org_id: string;
    org_name: string;
    status: string;
    price_id: string | null;
    current_period_end: string | null;
    has_customer: boolean;
  }[];
  recentInvoices?: {
    stripe_invoice_id: string | null;
    status: string;
    amount_paid: number;
    amount_due: number;
    currency: string;
    created_at: string;
    org_id: string;
    org_name: string;
  }[];
  referralStats?: { codes: number | null; attributions: number | null };
  users: { id: string; email: string; roles: string[]; created_at: string }[];
  recentCheckins: { user_id: string; checkin_date: string; created_at: string }[];
  warnings: string[];
}

/**
 * Fetches admin stats from the admin-stats Edge Function.
 *
 * Uses the direct-fetch pattern proven in src/lib/pushNotify.ts (NOT
 * supabase.functions.invoke — invoke-shaped requests died headerless at the
 * gateway). Auth: the live user JWT; the function verifies the admin role.
 */
export function useAdminStats() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setError("No active session");
        return;
      }
      const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-stats`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || `Request failed (${res.status})`);
        return;
      }
      setStats(body as AdminStats);
    } catch (err) {
      console.warn("[FB-DEBUG] useAdminStats fetch failed:", err);
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return { stats, error, isLoading, refetch: fetchStats };
}
