-- 65_fix_accept_org_invite_enum_cast.sql
-- FreeBrain Pro: accept_org_invite() failed on EVERY call with
--   "operator does not exist: user_role = text" (surfaced 2026-12-16).
--
-- WHY (same class as 63a/63b's "ENUM SAFETY" note — read before writing
--   SQL against user_roles):
--   `org_invites.role` is TEXT (64, table def) while `user_roles.role` is
--   the PostgreSQL enum `user_role`. There is no implicit text → enum
--   comparison operator, so the existence check
--     WHERE user_id = auth.uid() AND role = v_invite.role
--   raised BEFORE the insert could run — every invite acceptance failed
--   and rolled back atomically (the invite stayed pending, as designed).
--   Literal comparisons like `role = 'admin'` are fine (unknown literals
--   coerce to the enum); only TEXT-typed *values* break. The error's
--   position also proved every earlier check (auth, email, status,
--   org_memberships insert) was already passing.
--
-- THE FIX — cast at both touchpoints:
--   1. comparison: `role::text = v_invite.role` (enum → text, cannot fail;
--      matches 63b's established pattern)
--   2. insert:     `(v_invite.role)::public.user_role` — explicit cast,
--      because a bare text value in INSERT is assignment context, which
--      does not allow the I/O-conversion cast to enum.
--
-- Replaces the 64 body wholesale (CREATE OR REPLACE, same signature →
-- grants preserved). No schema changes. Migration 64 stays as-applied
-- history: fixes ship as new numbered migrations (the 63a/63b precedent).
--
-- RLS unchanged: SECURITY DEFINER, every policy scoped — no always-allow
-- policy of any kind, AGENTS.md §13.4.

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

    -- 2. App-wide role signal. Written with an existence check rather than
    --    ON CONFLICT: whether user_roles has a unique index is not provable
    --    from the migrations (the table itself has no CREATE TABLE —
    --    docs/ROLES.md §9.7), so do not depend on one.
    --    role::text because user_roles.role is the enum user_role while
    --    v_invite.role is TEXT — see header (ENUM SAFETY).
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

SELECT 'Migration 65: accept_org_invite() enum/text cast fix' AS status;
