import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export interface OrgSubscription {
  status: string;
  priceId: string | null;
  currentPeriodEnd: string | null;
  hasCustomer: boolean;
}

/**
 * Reads the org's mirrored subscription row (written by stripe-webhook;
 * clients only SELECT per migration 57 RLS). Null = never subscribed.
 */
export function useSubscription(orgId: string | null) {
  const [subscription, setSubscription] = useState<OrgSubscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refetch = useCallback(async () => {
    if (!orgId) {
      setSubscription(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const { data, error } = await supabase
      .from("subscriptions")
      .select("status, price_id, current_period_end, stripe_customer_id")
      .eq("org_id", orgId)
      .maybeSingle();
    if (error) {
      console.warn("[FB-DEBUG] useSubscription fetch failed:", error.message);
      setSubscription(null);
    } else if (data) {
      setSubscription({
        status: data.status,
        priceId: data.price_id,
        currentPeriodEnd: data.current_period_end,
        hasCustomer: !!data.stripe_customer_id,
      });
    } else {
      setSubscription(null);
    }
    setIsLoading(false);
  }, [orgId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { subscription, isLoading, refetch };
}
