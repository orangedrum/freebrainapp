-- 56_org_memberships.sql
-- FreeBrain Pro: org membership with role (director | faculty | trainer).
-- Also adds member-scoped policies on organizations and SECURITY DEFINER helpers
-- (so policies can check membership without recursive RLS on org_memberships).

CREATE TABLE IF NOT EXISTS public.org_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('brainlover_pro_director','brainlover_pro_faculty','freebrain_trainer')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','suspended')),
    invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE (org_id, user_id)
);

ALTER TABLE public.org_memberships ENABLE ROW LEVEL SECURITY;

-- ── Helper functions ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_memberships
    WHERE org_id = p_org_id AND user_id = auth.uid() AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_director(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_memberships
    WHERE org_id = p_org_id AND user_id = auth.uid()
      AND role = 'brainlover_pro_director' AND status = 'active'
  );
$$;

-- ── org_memberships policies ──────────────────────────────────

-- Members read their own row; directors read all rows of their org.
DROP POLICY IF EXISTS "Members can read own org memberships" ON public.org_memberships;
CREATE POLICY "Members can read own org memberships"
ON public.org_memberships FOR SELECT
USING (user_id = auth.uid() OR public.is_org_director(org_id));

-- Directors add members (invite flow, Phase 2).
-- Users create their own director membership during org creation.
-- NOTE: invitee self-insert on acceptance is added together with the Phase 2 invite flow.
DROP POLICY IF EXISTS "Users can join orgs" ON public.org_memberships;
CREATE POLICY "Users can join orgs"
ON public.org_memberships FOR INSERT
WITH CHECK (
  public.is_org_director(org_id)
  OR (user_id = auth.uid() AND role = 'brainlover_pro_director')
);

-- Only directors manage membership rows of their org.
DROP POLICY IF EXISTS "Directors can update org memberships" ON public.org_memberships;
CREATE POLICY "Directors can update org memberships"
ON public.org_memberships FOR UPDATE
USING (public.is_org_director(org_id));

DROP POLICY IF EXISTS "Directors can remove org memberships" ON public.org_memberships;
CREATE POLICY "Directors can remove org memberships"
ON public.org_memberships FOR DELETE
USING (public.is_org_director(org_id));

-- ── Additional organizations policies ─────────────────────────

-- Any active member can read the org row.
DROP POLICY IF EXISTS "Members can read their organization" ON public.organizations;
CREATE POLICY "Members can read their organization"
ON public.organizations FOR SELECT
USING (public.is_org_member(id));

-- Directors can update their org (billing status is mostly written by webhook/service role).
DROP POLICY IF EXISTS "Directors can update their organization" ON public.organizations;
CREATE POLICY "Directors can update their organization"
ON public.organizations FOR UPDATE
USING (public.is_org_director(id));

SELECT 'Migration 56: org_memberships ready' as status;
