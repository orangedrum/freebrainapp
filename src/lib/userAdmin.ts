import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase";
import { getOtpRedirectUrl } from "@/lib/otpRedirect";
import { isDevBypassMode } from "@/lib/devBypass";
import { listPreviewOrgMembers } from "@/lib/devBypassProSeed";

/** One active member of a facility (emails only exist server-side). */
export interface OrgMember {
  user_id: string;
  email: string;
  role: string;
  status: string;
  joined_at: string;
}

interface ManagedResponse {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

/**
 * Call the manage-users Edge Function (direct-fetch pattern from
 * useAdminStats.ts — NOT supabase.functions.invoke).
 *
 * Actions and their server-side authorization:
 *   list_members / remove_member — org director (or platform admin)
 *   update_email / delete_user   — platform admin only
 */
async function callManageUsers(payload: Record<string, unknown>): Promise<ManagedResponse> {
  if (isDevBypassMode()) {
    // Preview Role is a browser sandbox — it must never mutate real data.
    return { ok: false, error: "dev_bypass" };
  }
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return { ok: false, error: "No active session" };

    const res = await fetch(`${SUPABASE_URL}/functions/v1/manage-users`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      console.warn("[FB-DEBUG] manage-users failed:", body?.error || res.status);
      return { ok: false, error: body?.error || `Request failed (${res.status})` };
    }
    return { ok: true, data: body ?? {} };
  } catch (err) {
    console.warn("[FB-DEBUG] manage-users threw:", err);
    return { ok: false, error: (err as Error).message };
  }
}

/** Active members of a facility, with emails (director/admin only). */
export async function listOrgMembers(orgId: string): Promise<{ members: OrgMember[]; error?: string }> {
  // Preview Role is a browser sandbox: `callManageUsers` refuses to call the
  // Edge Function with a fake token, which used to render "No members yet"
  // even though the mock seat table had rows. Serve the same shape locally.
  if (isDevBypassMode()) return { members: listPreviewOrgMembers(orgId) };
  const result = await callManageUsers({ action: "list_members", org_id: orgId });
  if (!result.ok) return { members: [], error: result.error };
  return { members: (result.data?.members as OrgMember[]) ?? [] };
}

/**
 * Remove a member's seat. The server deletes the login too when it is their
 * only facility, they own none, and they have no personal profile.
 */
export async function removeOrgMember(orgId: string, userId: string): Promise<ManagedResponse> {
  return callManageUsers({ action: "remove_member", org_id: orgId, user_id: userId });
}

/** Change a user's login email (platform admin). */
export async function updateUserEmail(userId: string, email: string): Promise<ManagedResponse> {
  return callManageUsers({ action: "update_email", user_id: userId, email });
}

/** Full purge: owned facilities + data + roles + account (platform admin). */
export async function deleteAdminUser(userId: string): Promise<ManagedResponse> {
  return callManageUsers({ action: "delete_user", user_id: userId });
}

/** Rename a facility and/or move the director's login email (platform admin). */
export async function updateAdminOrg(
  orgId: string,
  name: string,
  directorEmail?: string
): Promise<ManagedResponse> {
  return callManageUsers({ action: "update_org", org_id: orgId, name, director_email: directorEmail ?? "" });
}

/**
 * Delete a facility with its residents, check-ins and invites (platform
 * admin). Member logins are kept — remove them from the Users panel.
 */
export async function deleteAdminOrg(orgId: string): Promise<ManagedResponse> {
  return callManageUsers({ action: "delete_org", org_id: orgId });
}

/**
 * Re-send a magic sign-in link to any account — the same GoTrue email
 * delivery the app already uses everywhere (orgInvites.ts). No account is
 * ever created here (shouldCreateUser stays false).
 */
export async function resendSignInEmail(email: string): Promise<{ ok: boolean; error?: string }> {
  if (isDevBypassMode()) {
    console.warn("[FB-DEBUG] resendSignInEmail skipped (dev-bypass):", email);
    return { ok: true };
  }
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: getOtpRedirectUrl("") },
  });
  if (error) {
    console.warn("[FB-DEBUG] resendSignInEmail failed:", error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
