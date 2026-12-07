-- 62_pro_org_scoping.sql
-- FreeBrain Pro: add nullable org_id to the 4 EXISTING tables (extend, never duplicate),
-- backfill, and replace managed_checkins' legacy always-allow policies with org-scoped ones.
-- Additive only — no existing table/column is dropped.

-- ── 1. Add org_id to existing tables ──────────────────────────

ALTER TABLE public.managed_freebrainers
  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

ALTER TABLE public.managed_checkins
  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

ALTER TABLE public.caregiver_links
  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

-- ── 2. Backfill org_id on existing managed_checkins ───────────

UPDATE public.managed_checkins mc
SET org_id = mf.org_id
FROM public.managed_freebrainers mf
WHERE mf.id = mc.managed_freebrainer_id
  AND mc.org_id IS NULL
  AND mf.org_id IS NOT NULL;

-- ── 3. managed_freebrainers: org-member policies (keep legacy managed_by) ──

ALTER TABLE public.managed_freebrainers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can read managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Org members can read managed freebrainers"
ON public.managed_freebrainers FOR SELECT
USING (org_id IS NOT NULL AND public.is_org_member(org_id));

DROP POLICY IF EXISTS "Org members can insert managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Org members can insert managed freebrainers"
ON public.managed_freebrainers FOR INSERT
WITH CHECK (org_id IS NOT NULL AND public.is_org_member(org_id));

DROP POLICY IF EXISTS "Org members can update managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Org members can update managed freebrainers"
ON public.managed_freebrainers FOR UPDATE
USING (org_id IS NOT NULL AND public.is_org_member(org_id));

DROP POLICY IF EXISTS "Org directors can delete managed freebrainers" ON public.managed_freebrainers;
CREATE POLICY "Org directors can delete managed freebrainers"
ON public.managed_freebrainers FOR DELETE
USING (org_id IS NOT NULL AND public.is_org_director(org_id));

-- ── 4. managed_checkins: replace legacy always-allow policies with org-scoped ──
--    Legacy policies (migration 02) allowed anyone to read/write (unqualified TRUE).
--    Access is now: active org member of the owning org, OR the legacy
--    personal BrainLover (managed_freebrainers.managed_by), OR the checker themselves.
--    Safe to tighten: no app code queries managed_checkins yet (verified 2026-12-02);
--    the points UI arrives in Phase 2 on top of these policies.

ALTER TABLE public.managed_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Pros can read managed checkins" ON public.managed_checkins;
DROP POLICY IF EXISTS "Pros can insert managed checkins" ON public.managed_checkins;
DROP POLICY IF EXISTS "Pros can update managed checkins" ON public.managed_checkins;

DROP POLICY IF EXISTS "Org members can read managed checkins" ON public.managed_checkins;
CREATE POLICY "Org members can read managed checkins"
ON public.managed_checkins FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.managed_freebrainers mf
    WHERE mf.id = managed_checkins.managed_freebrainer_id
      AND (mf.org_id IS NOT NULL AND public.is_org_member(mf.org_id)
           OR mf.managed_by = auth.uid())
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
           OR mf.managed_by = auth.uid())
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
           OR mf.managed_by = auth.uid())
  )
  OR checked_by = auth.uid()
);

-- ── 5. caregiver_links / profiles ─────────────────────────────
--    org_id columns added above. Their LEGACY policies (including the
--    unqualified-TRUE policy on caregiver_links) are intentionally left untouched:
--    the free-tier invite flow depends on them and must not regress.
--    Tightening caregiver_links RLS is scheduled for Phase 5, gated on the
--    free-tier regression suite (see docs/PRO_B2B_PLAN.md step 5.2).

ALTER TABLE public.caregiver_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

SELECT 'Migration 62: pro org scoping applied (org_id on 4 tables, managed_checkins RLS fixed)' as status;
