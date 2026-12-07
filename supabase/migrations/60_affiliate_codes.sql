-- 60_affiliate_codes.sql
-- FreeBrain Pro: PromoteKit referral codes per org/user.
-- The code maps to a PromoteKit referral id; attribution arrives via promotekit-webhook.
-- Additive only.

CREATE TABLE IF NOT EXISTS public.affiliate_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,                    -- human-shareable code / link slug
    promotekit_referral_id TEXT,                  -- PromoteKit's referral id for this code
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.affiliate_codes ENABLE ROW LEVEL SECURITY;

-- Org members can read their org's codes.
DROP POLICY IF EXISTS "Org members can read affiliate codes" ON public.affiliate_codes;
CREATE POLICY "Org members can read affiliate codes"
ON public.affiliate_codes FOR SELECT
USING (public.is_org_member(org_id));

-- A member can create their own code (org creation / affiliate flow, Phase 4).
DROP POLICY IF EXISTS "Members can create own affiliate code" ON public.affiliate_codes;
CREATE POLICY "Members can create own affiliate code"
ON public.affiliate_codes FOR INSERT
WITH CHECK (user_id = auth.uid() AND public.is_org_member(org_id));

SELECT 'Migration 60: affiliate_codes ready' as status;
