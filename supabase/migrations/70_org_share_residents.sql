-- ============================================================
-- 70_org_share_residents.sql
--
-- PRO_B2B_PLAN step 5.4 — director public/private sharing toggle.
--
-- PLAIN ENGLISH: The director of a facility gets a switch that says
-- "share resident data outside the org". This migration adds the switch's
-- storage (one column on `organizations`) and makes the community feed
-- obey it: when sharing is OFF, posts that carry an org resident's
-- identity (a Pro post linked to the org, or a post made on behalf of an
-- org resident) are hidden from everyone EXCEPT their own author. Plain
-- posts and consumer (non-org) posts are untouched.
--
-- DEFAULT is `true` (= today's behavior) so nothing changes until a
-- director flips the switch. Idempotent — safe to run more than once.
--
-- Test criteria (PRO_B2B_PLAN 5.4):
--   [ ] SELECT share_residents FROM organizations — column exists, true
--   [ ] With share_residents = false: another account sees NO org-linked
--       community posts; the author still sees their own
--   [ ] With share_residents = true: feed identical to before
--   [ ] Consumer brainlover posts (no org link) always visible
-- ============================================================

-- ── 1. The switch itself ──
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS share_residents BOOLEAN NOT NULL DEFAULT true;

-- ── 2. Policy helper ──
-- SECURITY DEFINER so the community_posts policy below can read the org
-- row even when the VIEWER is not a member of that org (a consumer
-- reading the feed). Mirrors the is_org_member/is_org_director pattern
-- from migration 56. Falls back to `true` when the org row is missing —
-- fail-open preserves today's visibility for any legacy/orphan link.
CREATE OR REPLACE FUNCTION public.is_org_sharing_enabled(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT share_residents FROM public.organizations WHERE id = p_org_id),
    true
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_org_sharing_enabled(UUID) TO authenticated;

-- ── 3. Community feed read policy ──
-- Replaces migration 03's unconditional always-allow read. A post is hidden
-- when it is attributed to an org resident (posted_as_pro link, or
-- on_behalf_of_id pointing at an org resident) AND that org's sharing is
-- off. Authors always keep their own posts. The caregiver_links
-- subquery is safe for every viewer: its SELECT policy is always-allow
-- (migration 01, re-asserted in 36).
DROP POLICY IF EXISTS "Allow read access to community posts" ON public.community_posts;
CREATE POLICY "Allow read access to community posts"
ON public.community_posts FOR SELECT
USING (
  user_id = auth.uid()
  OR posted_by_id = auth.uid()
  OR NOT EXISTS (
    SELECT 1
    FROM public.caregiver_links cl
    WHERE cl.org_id IS NOT NULL
      AND NOT public.is_org_sharing_enabled(cl.org_id)
      AND (
        (community_posts.posted_as_pro = true
          AND cl.caregiver_id = community_posts.posted_by_id)
        OR (community_posts.on_behalf_of_id IS NOT NULL
          AND cl.patient_id = community_posts.on_behalf_of_id)
      )
  )
);

-- ── 4. Verify ──
SELECT
  (SELECT count(*) FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'organizations'
     AND column_name = 'share_residents') AS column_exists,
  (SELECT count(*) FROM pg_policies
   WHERE tablename = 'community_posts'
     AND policyname = 'Allow read access to community posts') AS policy_exists;
