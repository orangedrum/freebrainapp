-- 61_affiliate_attributions.sql
-- FreeBrain Pro: click → signup → conversion tracking for PromoteKit referrals.
-- Written by the promotekit-webhook Edge Function (service role), idempotent
-- on promotekit_event_id. Additive only.

CREATE TABLE IF NOT EXISTS public.affiliate_attributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code_id UUID REFERENCES public.affiliate_codes(id) ON DELETE SET NULL,
    referrer_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,  -- the referred org (set at signup/conversion)
    event_type TEXT NOT NULL CHECK (event_type IN ('click','signup','conversion')),
    promotekit_event_id TEXT UNIQUE,               -- webhook idempotency key
    visitor_id TEXT,
    credited BOOLEAN NOT NULL DEFAULT false,       -- true once credits_ledger row exists
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.affiliate_attributions ENABLE ROW LEVEL SECURITY;

-- Org members can read attributions that belong to their org
-- (clicks with no org yet are webhook-internal and not client-readable).

DROP POLICY IF EXISTS "Org members can read affiliate attributions" ON public.affiliate_attributions;
CREATE POLICY "Org members can read affiliate attributions"
ON public.affiliate_attributions FOR SELECT
USING (org_id IS NOT NULL AND public.is_org_member(org_id));

SELECT 'Migration 61: affiliate_attributions ready' as status;
