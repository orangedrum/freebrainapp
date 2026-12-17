-- 66_scope_legacy_managed_policies.sql
-- FreeBrain Pro hardening — found 2026-12-16 during the two-org RLS probe.
--
-- Why: migration 62 deliberately KEPT migration 02's legacy `managed_by`
-- policies alongside the org-member policies (62 §3 comment: "keep legacy
-- managed_by"). Because Postgres ORs all policies for a command, the legacy
-- policies had NO org check, which meant:
--   * legacy INSERT WITH CHECK (auth.uid() = managed_by) let ANY authenticated
--     user plant a managed_freebrainers row into ANY org (managed_by = self);
--     it then appeared in that org's dashboard and stayed readable/writable
--     with zero membership;
--   * a member revoked from an org kept read/write on rows they had created.
--
-- Fix: scope every legacy branch to CONSUMER rows only (org_id IS NULL).
-- Org-scoped rows become reachable ONLY through is_org_member/is_org_director.
-- Consumer tier is untouched: migration 62 added org_id as NULL and backfilled
-- only managed_checkins from managed_freebrainers — all pre-62 rows have
-- org_id IS NULL, so their legacy access path is preserved exactly.
--
-- Restrictive only: no table, column, or row is touched; policies only.
-- Rollback = re-run migration 02's four CREATE POLICY statements and
-- migration 62's three managed_checkins statements verbatim.

-- ── 1. managed_freebrainers: legacy policies → consumer rows only ──────

DROP POLICY IF EXISTS "Pros can read their managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Pros can read their managed freebrainers"
ON public.managed_freebrainers FOR SELECT
USING (org_id IS NULL AND auth.uid() = managed_by);

DROP POLICY IF EXISTS "Pros can insert their managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Pros can insert their managed freebrainers"
ON public.managed_freebrainers FOR INSERT
WITH CHECK (org_id IS NULL AND auth.uid() = managed_by);

DROP POLICY IF EXISTS "Pros can update their managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Pros can update their managed freebrainers"
ON public.managed_freebrainers FOR UPDATE
USING (org_id IS NULL AND auth.uid() = managed_by);

DROP POLICY IF EXISTS "Pros can delete their managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Pros can delete their managed freebrainers"
ON public.managed_freebrainers FOR DELETE
USING (org_id IS NULL AND auth.uid() = managed_by);

-- ── 2. managed_checkins: mf.managed_by escape clause → consumer rows only ──
--    Predicates are otherwise IDENTICAL to migration 62 (same EXISTS shape,
--    same operator precedence: (A AND B) OR (C AND D)). The checked_by
--    clauses are kept: a checker always retains access to their own records.

DROP POLICY IF EXISTS "Org members can read managed checkins" ON public.managed_checkins;
CREATE POLICY "Org members can read managed checkins"
ON public.managed_checkins FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.managed_freebrainers mf
    WHERE mf.id = managed_checkins.managed_freebrainer_id
      AND (mf.org_id IS NOT NULL AND public.is_org_member(mf.org_id)
           OR (mf.org_id IS NULL AND mf.managed_by = auth.uid()))
  )
  OR checked_by = auth.uid()
);

DROP POLICY IF EXISTS "Org members can insert managed checkins" ON public.managed_checkins;
CREATE POLICY "Org members can insert managed checkins"
ON public.managed_checkins FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.managed_freebrainers mf
    WHERE mf.id = managed_checkins.managed_freebrainer_id
      AND (mf.org_id IS NOT NULL AND public.is_org_member(mf.org_id)
           OR (mf.org_id IS NULL AND mf.managed_by = auth.uid()))
  )
  AND (checked_by = auth.uid() OR checked_by IS NULL)
);

DROP POLICY IF EXISTS "Org members can update managed checkins" ON public.managed_checkins;
CREATE POLICY "Org members can update managed checkins"
ON public.managed_checkins FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.managed_freebrainers mf
    WHERE mf.id = managed_checkins.managed_freebrainer_id
      AND (mf.org_id IS NOT NULL AND public.is_org_member(mf.org_id)
           OR (mf.org_id IS NULL AND mf.managed_by = auth.uid()))
  )
  OR checked_by = auth.uid()
);

SELECT 'Migration 66: legacy managed policies scoped to org_id IS NULL (consumer rows only)' as status;
