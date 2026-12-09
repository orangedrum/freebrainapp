import { supabase } from "@/lib/supabase";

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
 * RLS: migration 47 lets an authenticated user insert/update only their own
 * row (`auth.uid() = user_id`), so callers must pass their own user id for
 * self-service flows. Setting a role on someone ELSE needs an elevated path
 * (invite RPC / service role) — not this helper.
 *
 * NEVER downgrades `admin`. The `admin` role is referenced by ~25 RLS
 * policies (playlists, virtual sessions) that grant write access — silently
 * overwriting it with a Pro role would break admin capabilities while the UI
 * still looked fine. Admins pass ProGuard via `isAdmin` anyway, so skipping
 * the write costs nothing.
 *
 * Mirrors the upsert shape already used by onboarding (check-then-insert),
 * extracted here so Pro flows share one implementation instead of copying it.
 */
export async function upsertUserRole(userId: string, role: string): Promise<void> {
  const { data: existing, error: readError } = await (supabase
    .from("user_roles") as any)
    .select("id, role")
    .eq("user_id", userId)
    .maybeSingle();

  if (readError) {
    throw new Error(`Role check failed: ${readError.message}`);
  }

  if (existing) {
    if (existing.role === "admin" && role !== "admin") {
      console.warn(
        `[FB-DEBUG] upsertUserRole: keeping existing 'admin' role for ${userId} (requested '${role}')`
      );
      return;
    }
    if (existing.role === role) {
      return;
    }
    const { error } = await (supabase.from("user_roles") as any)
      .update({ role })
      .eq("user_id", userId);
    if (error) throw new Error(`Role update failed: ${error.message}`);
    return;
  }

  const { error } = await (supabase.from("user_roles") as any)
    .insert({ user_id: userId, role });
  if (error) throw new Error(`Role insert failed: ${error.message}`);
}
