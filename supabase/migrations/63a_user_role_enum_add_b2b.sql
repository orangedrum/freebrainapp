-- 63a_user_role_enum_add_b2b.sql
-- Run FIRST, as its own query. Then run 63b. The two files must stay separate.
--
-- WHY THIS EXISTS
--   `user_roles.role` is the PostgreSQL enum type `user_role`, NOT text.
--   That type was created OUTSIDE the migrations directory — the same drift
--   as the `user_roles` CREATE TABLE and `profiles.caregiver_type`
--   (docs/ROLES.md §9.7). Nothing in supabase/migrations/ ever adds the B2B
--   labels, so any write of a b2b_* value fails with:
--
--     22P02: invalid input value for enum user_role: "b2b_director"
--
--   This blocked OrgCreation from ever granting a director role, and it is
--   why the first run of 63b stopped at the user_roles UPDATE.
--
-- WHY IT IS A SEPARATE FILE (do not merge with 63b)
--   PostgreSQL: "If ALTER TYPE ... ADD VALUE ... is executed inside a
--   transaction block, the new value cannot be used until after the
--   transaction has been committed." The Supabase SQL Editor sends an
--   entire script as one multi-statement string, i.e. ONE transaction.
--   So the labels must be added and committed here, and only then — in 63b —
--   can any statement write them into a row.
--
-- This file therefore ONLY adds labels. It must not touch any table.
--
-- Idempotent: IF NOT EXISTS makes a re-run a no-op.

ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'b2b_director';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'b2b_faculty';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'b2b_trainer';

-- `pro` (Professional Caregiver) is KEPT as a live consumer role — see
-- docs/ROLES.md §1. Professional-BrainLover onboarding writes it
-- (useOnboardingSubmit), and no account currently holds it, so its presence
-- on the list has never been exercised. Add it defensively: IF NOT EXISTS
-- makes this a no-op if it was already there, and prevents the same 22P02
-- failure on the professional onboarding path if it was not.
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'pro';

-- Plain string, deliberately: nothing here may read the labels back.
SELECT '63a done — b2b_* labels added to user_role. Now run 63b.' AS status;
