-- 55_organizations.sql
-- FreeBrain Pro: organizations — the B2B account entity (one Stripe subscription per org).
-- Additive only — does NOT drop existing tables, columns, or policies.

CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT,
    subscription_status TEXT NOT NULL DEFAULT 'none',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

-- Creator can read/update their own org.
-- Member-scoped policies are added in 56 once org_memberships exists.

DROP POLICY IF EXISTS "Creators can read their organization" ON public.organizations;
CREATE POLICY "Creators can read their organization"
ON public.organizations FOR SELECT
USING (created_by = auth.uid());

DROP POLICY IF EXISTS "Creators can create organizations" ON public.organizations;
CREATE POLICY "Creators can create organizations"
ON public.organizations FOR INSERT
WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Creators can update their organization" ON public.organizations;
CREATE POLICY "Creators can update their organization"
ON public.organizations FOR UPDATE
USING (created_by = auth.uid());

SELECT 'Migration 55: organizations ready' as status;
