import { supabase } from "@/lib/supabase";

/** One `user_roles` row (unique on `user_id + role`, NOT on `user_id`). */
interface UserRoleRow {
  id: string;
  role: string;
}

/**
 * user_roles — the single global role signal for a user (docs/ROLES.md §1).
 *
 * This is what AuthContext reads into `userRole`, which drives route guards
 * (ProGuard), sidebar nav, and the default dashboard. It is deliberately
 * distinct from `org_memberships.role`, which is scoped to ONE organization.
 * A Pro director therefore has the role in both places:
 *   user_roles       → "this person is a Pro director" (app-wide)
 *   org_memberships  → "…of THIS org" (data scoping / RLS)
 *
 * IMPORTANT — this table is unique on `(user_id, role)` (migrations 07/21/45
 * all `ON CONFLICT (user_id, role)`), so ONE account can hold SEVERAL rows.
 * The admin test account is both `admin` and `freebrainer`. Every read here
 * must therefore take the whole array — a `.maybeSingle()` used to throw
 * `JSON object requested, multiple (or no) rows returned`, which bricked Pro
 * org creation (and onboarding) for any multi-role account.
 *
 * RLS: migration 47 lets an authenticated user insert/update only their own
 * row (`auth.uid() = user_id`), so callers must pass their own user id for
 * self-service flows. Setting a role on someone ELSE needs an elevated path
 * (invite RPC / service role) — not this helper.
 *
 * NEVER downgrades `admin`. The `admin` role is referenced by ~25 RLS
 * policies (playlists, virtual sessions) that grant write access — silently
 * overwriting it with a Pro role would break admin capabilities while the UI
 * still looked fine. Admins pass ProGuard via `isAdmin` anyway.
 *
 * How it is protected matters: the admin ROW is never touched, but the
 * requested role is still granted as its own NEW row. Returning early instead
 * meant an admin account could never hold a second role at all — which is
 * why OrgCreation never managed to write `b2b_director` for the admin test
 * account (2026-12-11). Since `user_roles` is unique on `(user_id, role)`,
 * adding a row is always safe, and AuthContext resolves `admin` first so the
 * account keeps its admin identity.
 *
 * Single implementation of the check-then-insert/update shape — Pro flows and
 * onboarding both call this instead of re-implementing it.
 */
export async function upsertUserRole(userId: string, role: string): Promise<void> {
  const { data, error: readError } = await (supabase
    .from("user_roles") as any)
    .select("id, role")
    .eq("user_id", userId);

  if (readError) {
    throw new Error(`Role check failed: ${readError.message}`);
  }

  const existing: UserRoleRow[] = Array.isArray(data) ? data : [];

  if (existing.some((row) => row.role === role)) {
    return;
  }

  // `admin` must survive every other role write. Rather than refusing the
  // write outright, fall through to an INSERT so the new role lands on its
  // own row and the admin row is never the one being repurposed.
  const holdsAdmin = existing.some((row) => row.role === "admin");
  const mustInsertInsteadOfReplace = role !== "admin" && holdsAdmin;

  if (holdsAdmin) {
    console.warn(
      `[FB-DEBUG] upsertUserRole: preserving 'admin' row for ${userId} — adding '${role}' as a separate row`
    );
  }

  if (existing.length > 0 && !mustInsertInsteadOfReplace) {
    // Scope by `id`, not just `user_id`: an account can hold several rows and
    // writing the same role into all of them would violate (user_id, role).
    const { error } = await (supabase.from("user_roles") as any)
      .update({ role })
      .eq("user_id", userId)
      .eq("id", existing[0].id);
    if (error) throw new Error(`Role update failed: ${error.message}`);
    return;
  }

  const { error } = await (supabase.from("user_roles") as any)
    .insert({ user_id: userId, role });
  if (error) throw new Error(`Role insert failed: ${error.message}`);
}
