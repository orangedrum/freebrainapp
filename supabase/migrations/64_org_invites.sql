-- 64_org_invites.sql
-- FreeBrain Pro: director → faculty/trainer seat invites (PRO_B2B_PLAN step 2.2).
--
-- WHY AN RPC INSTEAD OF POLICIES ALONE
--   Accepting an invite has to do THREE things atomically:
--     1. prove the caller owns the invited email,
--     2. create the `org_memberships` row,
--     3. mark the invite accepted so it cannot be replayed,
--   plus write the app-wide `user_roles` row (docs/ROLES.md §1: B2B roles live
--   in BOTH tables). Doing that across separate client writes means a crash
--   between them leaves a half-accepted invite, and doing it via RLS means
--   letting an invitee UPDATE their own membership row — where WITH CHECK
--   cannot see the old row, so nothing stops them editing `role` from
--   `b2b_faculty` to `b2b_director` first. One SECURITY DEFINER function
--   performs the whole sequence server-side with no privilege to abuse.
--
-- RLS: every policy here is scoped (director of the org, or the invited email).
-- No always-allow policy of any kind — AGENTS.md §13.4.

-- ── Table ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.org_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('b2b_faculty','b2b_trainer')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked')),
    invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    -- One seat per email per org: re-inviting an accepted member is a no-op,
    -- not a second membership.
    UNIQUE (org_id, email)
);

CREATE INDEX IF NOT EXISTS idx_org_invites_email ON public.org_invites (lower(email));
CREATE INDEX IF NOT EXISTS idx_org_invites_org_status ON public.org_invites (org_id, status);

ALTER TABLE public.org_invites ENABLE ROW LEVEL SECURITY;

-- ── Policies ──────────────────────────────────────────────────

-- Directors manage their own org's invites.
DROP POLICY IF EXISTS "Directors read own org invites" ON public.org_invites;
CREATE POLICY "Directors read own org invites"
ON public.org_invites FOR SELECT
USING (public.is_org_director(org_id));

DROP POLICY IF EXISTS "Directors create org invites" ON public.org_invites;
CREATE POLICY "Directors create org invites"
ON public.org_invites FOR INSERT
WITH CHECK (public.is_org_director(org_id) AND invited_by = auth.uid());

DROP POLICY IF EXISTS "Directors update org invites" ON public.org_invites;
CREATE POLICY "Directors update org invites"
ON public.org_invites FOR UPDATE
USING (public.is_org_director(org_id))
WITH CHECK (public.is_org_director(org_id));

DROP POLICY IF EXISTS "Directors delete org invites" ON public.org_invites;
CREATE POLICY "Directors delete org invites"
ON public.org_invites FOR DELETE
USING (public.is_org_director(org_id));

-- The invitee can see only their own invite, so /pro/join can list what is
-- waiting for them. They cannot UPDATE it — acceptance goes through
-- accept_org_invite() below, which is what makes the invite un-replayable.
DROP POLICY IF EXISTS "Invitees read their own org invite" ON public.org_invites;
CREATE POLICY "Invitees read their own org invite"
ON public.org_invites FOR SELECT
USING (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- The invitee must be able to see the NAME of the org that invited them
-- before accepting — otherwise /pro/join can only show an opaque UUID.
-- Read-only, and only while a invite for that exact address is still pending.
DROP POLICY IF EXISTS "Invitees can read the org they are invited to" ON public.organizations;
CREATE POLICY "Invitees can read the org they are invited to"
ON public.organizations FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.org_invites i
    WHERE i.org_id = organizations.id
      AND i.status = 'pending'
      AND lower(i.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);

-- ── Accept ────────────────────────────────────────────────────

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
    INSERT INTO public.org_memberships (org_id, user_id, role, status, invited_by)
    VALUES (v_invite.org_id, auth.uid(), v_invite.role, 'active', v_invite.invited_by)
    ON CONFLICT (org_id, user_id) DO NOTHING;

    -- 2. App-wide role signal. Written with an existence check rather than
    --    ON CONFLICT: whether user_roles has a unique index is not provable
    --    from the migrations (the table itself has no CREATE TABLE —
    --    docs/ROLES.md §9.7), so do not depend on one.
    IF NOT EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = auth.uid() AND role = v_invite.role
    ) THEN
        INSERT INTO public.user_roles (user_id, role)
        VALUES (auth.uid(), v_invite.role);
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

SELECT 'Migration 64: org_invites + accept_org_invite()' AS status;
