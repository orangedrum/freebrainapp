-- ============================================================
-- Migration 68: The platform administrator account is IMMUTABLE
--
-- Incident 2026-12-19: jeankaluza@gmail.com — the platform admin
-- (email gate in AuthContext, docs/ROLES.md §6) — was deleted during
-- org testing, taking every admin sign-in path with it.
--
-- The owner's rule: this account must NEVER be deleted or renamed,
-- by ANY path. So the rule lives in the database itself:
--   * BEFORE DELETE  → raises (blocks dashboard deletes, SQL editor,
--                      Edge Function deleteUser, app code — everything)
--   * BEFORE UPDATE OF email → raises (blocks the silent-rename path
--                      that caused the 2026-12-19 incident)
--
-- To ever undo this deliberately, DROP the two triggers below by hand.
-- ============================================================

CREATE OR REPLACE FUNCTION public.block_platform_admin_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF lower(old.email) = 'jeankaluza@gmail.com' THEN
        RAISE EXCEPTION 'PLATFORM ADMIN PROTECTED: the account jeankaluza@gmail.com can never be deleted';
    END IF;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS protect_platform_admin_delete ON auth.users;
CREATE TRIGGER protect_platform_admin_delete
    BEFORE DELETE ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.block_platform_admin_delete();

CREATE OR REPLACE FUNCTION public.block_platform_admin_email_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF lower(old.email) = 'jeankaluza@gmail.com'
       AND lower(coalesce(new.email, '')) <> 'jeankaluza@gmail.com' THEN
        RAISE EXCEPTION 'PLATFORM ADMIN PROTECTED: the email jeankaluza@gmail.com can never be changed';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_platform_admin_email ON auth.users;
CREATE TRIGGER protect_platform_admin_email
    BEFORE UPDATE OF email ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.block_platform_admin_email_change();

SELECT 'Migration 68: platform admin account protected (delete + rename blocked)' as status;
