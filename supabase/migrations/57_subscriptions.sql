-- 57_subscriptions.sql
-- FreeBrain Pro: Stripe subscription mirror. Source of truth = Stripe;
-- the stripe-webhook Edge Function (service role) writes these rows.
-- Clients only SELECT. Additive only.

CREATE TABLE IF NOT EXISTS public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'none'
        CHECK (status IN ('none','trialing','active','past_due','canceled','incomplete','unpaid')),
    price_id TEXT,
    current_period_start TIMESTAMP WITH TIME ZONE,
    current_period_end TIMESTAMP WITH TIME ZONE,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    UNIQUE (org_id)
);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Org members can read their subscription. No client INSERT/UPDATE policy:
-- only the webhook (service role, bypasses RLS) writes.

DROP POLICY IF EXISTS "Org members can read subscriptions" ON public.subscriptions;
CREATE POLICY "Org members can read subscriptions"
ON public.subscriptions FOR SELECT
USING (public.is_org_member(org_id));

SELECT 'Migration 57: subscriptions ready' as status;
