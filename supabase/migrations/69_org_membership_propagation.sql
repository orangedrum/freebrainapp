-- ============================================================
-- Migration 69: org membership propagates everywhere it must
--
-- Three CREATE OR REPLACE fixes for the 2026-12-19 walkthrough
-- failures (owner's role model: "everything created under the org
-- is seen by all org members"; "faculty check in / edit all org
-- residents"):
--
--  1) ensure_org_team(): ORG MEMBERSHIP REPLACES A PERSONAL TEAM
--     (owner decision 2026-12-19). Previously a member who already
--     had a consumer team was silently skipped, so they never
--     appeared on the org team's roster/leaderboard. Now: leaving
--     a personal team for the org team IS the rule — delete the
--     other membership, then join idempotently (manual EXISTS check;
--     the live table has no provable unique index — see the join
--     block's note).
--
--  2) accept_org_invite(): joining an org also joins its team at
--     accept time — not lazily on the next dashboard load.
--     Non-fatal by design: a team-sync hiccup logs a WARNING and
--     the dashboard's lazy sync retries; accepting an invite never
--     fails because of team bookkeeping.
--
--  3) is_linked_brainlover(): ORG BRANCH — any active org member
--     (director OR faculty) may read/write daily_checkins of any
--     resident of their org. Previously only personal links counted,
--     so faculty streaks/joint check-ins were RLS-blocked even on
--     Pro surfaces. Cross-org access stays impossible: is_org_member
--     is per-org and status-checked.
--
--  4) Data repair (idempotent): sub-account residents created
--     without org_id are re-tagged to their creator's org, their
--     caregiver_links rows follow, and every org member + org
--     resident lands on the org team (applying rule 1 above).
--
-- RLS unchanged: helpers stay SECURITY DEFINER and org-scoped; no
-- policy is added or widened. Replaces 67's ensure_org_team and
-- 65's accept_org_invite wholesale (same signatures → grants and
-- callers preserved; applied migrations stay as history, per the
-- 63a/63b + 65 precedent).
-- ============================================================

-- ── 1) ensure_org_team(p_org_id, p_member_id DEFAULT NULL) ────
CREATE OR REPLACE FUNCTION public.ensure_org_team(
    p_org_id UUID,
    p_member_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_team_id UUID;
    v_member UUID := COALESCE(p_member_id, auth.uid());
    v_org_name TEXT;
    v_code TEXT;
    v_creator UUID;
    v_role TEXT := COALESCE(auth.jwt() ->> 'role', '');
BEGIN
    -- Authorization: active org members, the service role (Edge Functions),
    -- or a direct SQL-editor session (session_user = 'postgres') for
    -- manual backfills. Everyone else is rejected.
    IF NOT public.is_org_member(p_org_id)
       AND v_role <> 'service_role'
       AND session_user <> 'postgres' THEN
        RAISE EXCEPTION 'Not authorized for this organization';
    END IF;

    SELECT team_id, name INTO v_team_id, v_org_name
    FROM public.organizations
    WHERE id = p_org_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Organization not found';
    END IF;

    -- Dangling-team guard: if the linked team was swept by the
    -- clean_empty_teams trigger (last member left), fall through and
    -- recreate instead of inserting against a ghost id (FK violation).
    IF v_team_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.teams WHERE id = v_team_id) THEN
        v_team_id := NULL;
    END IF;

    -- Create + link the org's team exactly once.
    IF v_team_id IS NULL THEN
        LOOP
            v_code := to_char(floor(random() * 900000 + 100000), 'FM999999');
            EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE code = v_code);
        END LOOP;

        -- teams.created_by is NOT NULL and must be a real auth user. The
        -- signed-in caller is the normal case; SQL-editor backfills have no
        -- JWT (auth.uid() IS NULL — hit 2026-12-19 16:41, rolled back) and
        -- may pass a resident id (no auth.users row), so fall back to any
        -- active org member. Fail loud if none exists — never insert NULL.
        v_creator := COALESCE(auth.uid(), v_member);
        IF v_creator IS NULL
           OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_creator) THEN
            SELECT user_id INTO v_creator
            FROM public.org_memberships
            WHERE org_id = p_org_id AND status = 'active'
            ORDER BY created_at
            LIMIT 1;
        END IF;
        IF v_creator IS NULL THEN
            RAISE EXCEPTION 'ensure_org_team: no valid teams.created_by (no caller, member is not an auth user, org has no active member)';
        END IF;

        INSERT INTO public.teams (name, code, conditions, created_by)
        VALUES (v_org_name, v_code, ARRAY['Org Team'], v_creator)
        RETURNING id INTO v_team_id;

        UPDATE public.organizations SET team_id = v_team_id WHERE id = p_org_id;
    END IF;

    -- Join the member: ORG MEMBERSHIP REPLACES A PERSONAL TEAM
    -- (owner decision 2026-12-19, migration 69) — one team per person.
    --
    -- ORDER IS LOAD-BEARING (hit 2026-12-19): migration 01's statement-
    -- level trigger `clean_empty_teams` (AFTER DELETE ON team_members)
    -- deletes EVERY team that has no members. Leaving the old team FIRST
    -- sweeps the just-created, still-empty org team → FK violation on
    -- the insert below. So: JOIN FIRST, leave second — by the time the
    -- DELETE fires, the org team has a member and survives; the old
    -- personal team, now empty, is swept (which is exactly its purpose).
    IF v_member IS NOT NULL THEN
        -- Insert ONLY the columns every working client path proves exist.
        -- The live table has NO `role` column: migration 01's CREATE TABLE
        -- IF NOT EXISTS was skipped (the table pre-existed) — hit
        -- 2026-12-19. No provable unique index either, so idempotency
        -- comes from this EXISTS check (scoped to THIS team — a member
        -- still on some other team must be inserted here before that
        -- other membership is dropped), not ON CONFLICT.
        IF NOT EXISTS (
            SELECT 1 FROM public.team_members
            WHERE user_id = v_member AND team_id = v_team_id
        ) THEN
            INSERT INTO public.team_members (team_id, user_id)
            VALUES (v_team_id, v_member);
        END IF;

        DELETE FROM public.team_members
        WHERE user_id = v_member AND team_id <> v_team_id;
    END IF;

    RETURN v_team_id;
END;
$$;

-- ── 2) accept_org_invite(p_invite_id) ────────────────────────
-- Body of migration 65 plus step 1b (org-team join at accept time).
CREATE OR REPLACE FUNCTION public.accept_org_invite(p_invite_id UUID)
RETURNS TABLE (
    invited_org_id UUID,
    invited_org_name TEXT,
    invited_role TEXT
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_invite public.org_invites%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT * INTO v_invite FROM public.org_invites WHERE id = p_invite_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invite not found';
    END IF;

    -- The JWT email is the only proof we have that this caller owns the seat.
    IF lower(v_invite.email) <> lower(coalesce(auth.jwt() ->> 'email', '')) THEN
        RAISE EXCEPTION 'Invite belongs to a different email address';
    END IF;

    IF v_invite.status <> 'pending' THEN
        RAISE EXCEPTION 'Invite is no longer pending';
    END IF;

    -- 1. Membership (UNIQUE (org_id, user_id) makes a re-accept harmless).
    --    org_memberships.role is TEXT, so no cast needed here.
    INSERT INTO public.org_memberships (org_id, user_id, role, status, invited_by)
    VALUES (v_invite.org_id, auth.uid(), v_invite.role, 'active', v_invite.invited_by)
    ON CONFLICT (org_id, user_id) DO NOTHING;

    -- 1b. Org-as-team at accept time (migration 69): the new member joins
    --     the org's team immediately. Non-fatal by design — logged loud,
    --     and the dashboard's lazy sync retries on next load.
    BEGIN
        PERFORM public.ensure_org_team(v_invite.org_id, auth.uid());
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'accept_org_invite: org team sync failed (lazy retry will follow): %', SQLERRM;
    END;

    -- 2. App-wide role signal. Written with an existence check rather than
    --    ON CONFLICT: whether user_roles has a unique index is not provable
    --    from the migrations (the table itself has no CREATE TABLE —
    --    docs/ROLES.md §9.7), so do not depend on one.
    --    role::text because user_roles.role is the enum user_role while
    --    v_invite.role is TEXT — see migration 65 header (ENUM SAFETY).
    IF NOT EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = auth.uid() AND role::text = v_invite.role
    ) THEN
        INSERT INTO public.user_roles (user_id, role)
        VALUES (auth.uid(), (v_invite.role)::public.user_role);
    END IF;

    -- 3. Consume the invite LAST: if any step above failed, it stays pending
    --    and can be retried.
    UPDATE public.org_invites
       SET status = 'accepted', accepted_at = timezone('utc', now())
     WHERE id = v_invite.id;

    RETURN QUERY
        SELECT o.id, o.name, v_invite.role
        FROM public.organizations o
        WHERE o.id = v_invite.org_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_org_invite(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_org_invite(uuid) TO authenticated;

-- ── 3) is_linked_brainlover(target_patient_id) ────────────────
-- Body of migration 37 plus the org branch: active members of the
-- resident's org count as valid BrainLovers for daily_checkins.
CREATE OR REPLACE FUNCTION public.is_linked_brainlover(target_patient_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.caregiver_links
    WHERE caregiver_id = auth.uid()
      AND patient_id = target_patient_id
  )
  OR EXISTS (
    SELECT 1 FROM public.managed_freebrainers
    WHERE managed_by = auth.uid()
      AND id = target_patient_id
  )
  OR EXISTS (
    SELECT 1 FROM public.managed_freebrainers mf
    WHERE mf.id = target_patient_id
      AND mf.org_id IS NOT NULL
      AND public.is_org_member(mf.org_id)
  )
  OR auth.uid() = target_patient_id;
$$;

-- ── 4) Data repair (idempotent) ──────────────────────────────
-- 4a. Sub-account residents born without org_id are re-tagged to
--     their creator's org (only creators with an active membership
--     qualify — consumer-only creators are untouched).
UPDATE public.managed_freebrainers mf
SET org_id = om.org_id
FROM public.org_memberships om
WHERE mf.org_id IS NULL
  AND om.user_id = mf.managed_by
  AND om.status = 'active';

-- 4b. Their link rows follow (delete_org purges org-owned links).
UPDATE public.caregiver_links cl
SET org_id = mf.org_id
FROM public.managed_freebrainers mf
WHERE cl.patient_id = mf.id
  AND cl.org_id IS NULL
  AND mf.org_id IS NOT NULL;

-- 4c. Every org member and org resident lands on the org team
--     (applies rule 1 above; session_user = 'postgres' authorizes).
DO $$
DECLARE
    r record;
BEGIN
    FOR r IN SELECT user_id, org_id FROM public.org_memberships WHERE status = 'active' LOOP
        PERFORM public.ensure_org_team(r.org_id, r.user_id);
    END LOOP;
    FOR r IN SELECT id, org_id FROM public.managed_freebrainers WHERE org_id IS NOT NULL LOOP
        PERFORM public.ensure_org_team(r.org_id, r.id);
    END LOOP;
END $$;

SELECT 'Migration 69: org membership propagation (team join + faculty check-in RLS + data repair)' AS status;
