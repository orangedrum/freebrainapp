-- 63b_role_renames_b2b_and_caregiver.sql
-- Run SECOND, only after 63a has committed. Two vocabulary renames, so the
-- data agrees with docs/ROLES.md.
--
-- 1. B2B identifiers:  brainlover_pro_* / freebrain_trainer  ->  b2b_*
--    "Pro" was overloaded three ways: the legacy consumer role `pro`
--    (professional caregiver), the B2B tier, and a hypothetical premium tier.
--    Naming the B2B tier `b2b_*` leaves "Pro" meaning only the product name.
--    Five things hold the old literals and must all be rewritten:
--      a) org_memberships.role CHECK constraint
--      b) org_memberships rows                    (TEXT column)
--      c) user_roles rows                         (enum column — see below)
--      d) is_org_director()  — SECURITY DEFINER, would silently return false
--      e) the "Users can join orgs" INSERT policy
--    Skipping (d) or (e) locks every director out of their own org.
--
-- 2. Legacy `caregiver` role -> `brainlover`.
--    `caregiver` is the ORIGINAL token (4a947e1 "Initial freeBrain app");
--    `brainlover` replaced it (3fadc6b). Every read path already treats them
--    as synonyms, current code never writes `caregiver`, and only legacy rows
--    still carry it.
--
-- ENUM SAFETY: `user_roles.role` is the enum `user_role`, and its OLD B2B
-- labels are NOT members of that enum (that is the whole reason 63a exists).
-- Writing `WHERE role IN ('brainlover_pro_director', ...)` makes PostgreSQL
-- cast those literals to `user_role` and fail with 22P02. Every comparison
-- against an old label is therefore done as TEXT: `role::text = '...'`.
-- The SET side uses the new labels, which 63a has already committed.
--
-- Idempotent: re-running produces no changes and no errors.

-- ── 1a. Drop the CHECK constraint that lists the old B2B identifiers ──
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.org_memberships'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%brainlover_pro_%'
  LOOP
    EXECUTE format('ALTER TABLE public.org_memberships DROP CONSTRAINT %I', c.conname);
    RAISE NOTICE 'migration 63b: dropped org_memberships constraint %', c.conname;
  END LOOP;
END $$;

-- ── 1b. Rewrite org_memberships rows (TEXT column, no enum risk) ──
UPDATE public.org_memberships
SET role = CASE role
    WHEN 'brainlover_pro_director' THEN 'b2b_director'
    WHEN 'brainlover_pro_faculty'  THEN 'b2b_faculty'
    WHEN 'freebrain_trainer'       THEN 'b2b_trainer'
    ELSE role
  END
WHERE role IN ('brainlover_pro_director', 'brainlover_pro_faculty', 'freebrain_trainer');

-- ── 1c. Rewrite user_roles rows — compare as TEXT (see ENUM SAFETY) ──
-- One statement per old label: a CASE on an enum column would have to cast
-- every branch, including the old labels, back to the enum.
UPDATE public.user_roles SET role = 'b2b_director'
 WHERE role::text = 'brainlover_pro_director';
UPDATE public.user_roles SET role = 'b2b_faculty'
 WHERE role::text = 'brainlover_pro_faculty';
UPDATE public.user_roles SET role = 'b2b_trainer'
 WHERE role::text = 'freebrain_trainer';

-- ── 1d. Re-add the CHECK with the new vocabulary ──
-- Drop defensively: 1a removes the constraint by *definition*, this also
-- removes a leftover by *name* (or a previously-added b2b_* one on re-run)
-- so the ADD below can never collide.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.org_memberships'::regclass
      AND contype = 'c'
      AND (pg_get_constraintdef(oid) ILIKE '%brainlover_pro_%'
           OR pg_get_constraintdef(oid) ILIKE '%freebrain_trainer%'
           OR pg_get_constraintdef(oid) ILIKE '%b2b_director%')
  LOOP
    EXECUTE format('ALTER TABLE public.org_memberships DROP CONSTRAINT %I', c.conname);
    RAISE NOTICE 'migration 63b: dropped org_memberships constraint %', c.conname;
  END LOOP;
END $$;

ALTER TABLE public.org_memberships
  ADD CONSTRAINT org_memberships_role_check
  CHECK (role IN ('b2b_director', 'b2b_faculty', 'b2b_trainer'));

-- ── 1e. Recreate is_org_director() with the new literal ──
-- SECURITY DEFINER, so it runs with owner privileges and would otherwise keep
-- matching the old string against rows that no longer contain it.
CREATE OR REPLACE FUNCTION public.is_org_director(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.org_memberships
    WHERE org_id = p_org_id AND user_id = auth.uid()
      AND role = 'b2b_director' AND status = 'active'
  );
$$;

-- ── 1f. Recreate the INSERT policy that hardcodes the director literal ──
DROP POLICY IF EXISTS "Users can join orgs" ON public.org_memberships;
CREATE POLICY "Users can join orgs"
ON public.org_memberships FOR INSERT
WITH CHECK (
  public.is_org_director(org_id)
  OR (user_id = auth.uid() AND role = 'b2b_director')
);

-- ── 2. Retire the legacy `caregiver` role value ──
-- The (user_id, role) unique index would reject the rewrite when an account
-- already holds BOTH `caregiver` and `brainlover` — drop the stale duplicate
-- first, then convert the rest. Both comparisons are against labels that
-- already exist in `user_role`, so no enum cast can fail here.
DELETE FROM public.user_roles ur
WHERE ur.role = 'caregiver'
  AND EXISTS (
    SELECT 1 FROM public.user_roles x
    WHERE x.user_id = ur.user_id AND x.role = 'brainlover'
  );

UPDATE public.user_roles
SET role = 'brainlover'
WHERE role = 'caregiver';

SELECT '63b done — b2b_* identifiers live, caregiver retired.' AS status;
