-- ============================================================
-- Migration 67: An organization IS its own team (org-as-team)
--
-- Every organization gets one team, linked via organizations.team_id.
-- Members (director, faculty) and managed residents join it so the org
-- shows up on the same leaderboard / rally / join-by-code screens that
-- consumer teams use.
--
-- ONE implementation: ensure_org_team() is called by the client
-- (src/lib/orgTeam.ts) from the Pro dashboard load and from addResident.
-- It is idempotent — safe to call on every page load.
-- ============================================================

-- 1) Link column: which team belongs to this organization.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL;

-- 2) ensure_org_team(p_org_id, p_member_id DEFAULT NULL) → team id
--    * creates the team (name = org name, 6-digit join code) if missing
--    * links it to the organization
--    * adds p_member_id (default: the caller) unless they are already on
--      a team — team_members.user_id is UNIQUE, nobody is ever moved off
--      an existing team.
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

    -- Create + link the org's team exactly once.
    IF v_team_id IS NULL THEN
        LOOP
            v_code := to_char(floor(random() * 900000 + 100000), 'FM999999');
            EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE code = v_code);
        END LOOP;

        INSERT INTO public.teams (name, code, conditions, created_by)
        VALUES (v_org_name, v_code, ARRAY['Org Team'], auth.uid())
        RETURNING id INTO v_team_id;

        UPDATE public.organizations SET team_id = v_team_id WHERE id = p_org_id;
    END IF;

    -- Join the member unless they already belong to a team.
    IF v_member IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.team_members WHERE user_id = v_member) THEN
        INSERT INTO public.team_members (team_id, user_id, role)
        VALUES (v_team_id, v_member, 'member');
    END IF;

    RETURN v_team_id;
END;
$$;

-- 3) Deleting an organization dissolves its team (team_members cascade
--    via the FK on teams.id). Covers manage-users delete_org and the
--    org-creation rollback path.
CREATE OR REPLACE FUNCTION public.dissolve_org_team()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    DELETE FROM public.teams WHERE id = OLD.team_id;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trigger_dissolve_org_team ON public.organizations;
CREATE TRIGGER trigger_dissolve_org_team
    AFTER DELETE ON public.organizations
    FOR EACH ROW
    EXECUTE FUNCTION public.dissolve_org_team();

SELECT 'Migration 67: org-as-team ready' as status;
