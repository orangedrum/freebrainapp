-- 59_credits_ledger.sql
-- FreeBrain Pro: append-only credits ledger.
-- RULE: never UPDATE or DELETE a row's amount. Balance = SUM(amount).
-- New earnings/spends = INSERT. Reasons: affiliate | proxy_checkin | content_view | manual_adjustment.
-- Additive only.

CREATE TABLE IF NOT EXISTS public.credits_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,   -- who earned/spent
    amount INTEGER NOT NULL,                                     -- positive = earn, negative = spend
    reason TEXT NOT NULL CHECK (reason IN ('affiliate','proxy_checkin','content_view','manual_adjustment')),
    reference_id TEXT,                                           -- idempotency key (e.g. Stripe/PromoteKit event id)
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    -- Idempotency: the same event can only credit once per org+reason.
    -- (NULL reference_id rows are exempt — Postgres treats NULLs as distinct.)
    UNIQUE (org_id, reason, reference_id)
);

ALTER TABLE public.credits_ledger ENABLE ROW LEVEL SECURITY;

-- Org members can read their ledger. No client INSERT/INSERT policy in Phase 1:
-- webhook/service role writes only. Client-earned reasons (proxy_checkin)
-- get an INSERT policy together with the Phase 2 points UI.

DROP POLICY IF EXISTS "Org members can read credits ledger" ON public.credits_ledger;
CREATE POLICY "Org members can read credits ledger"
ON public.credits_ledger FOR SELECT
USING (public.is_org_member(org_id));

SELECT 'Migration 59: credits_ledger ready (append-only)' as status;
