import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase";
import { getOtpRedirectUrl } from "@/lib/otpRedirect";
import { isDevBypassMode } from "@/lib/devBypass";

/** Result of one provision-facility call. */
export interface ProvisionResult {
  ok: boolean;
  /** True when the account already existed and was reused. */
  userReused?: boolean;
  /** The director's sign-in email could not be sent (facility still exists). */
  emailError?: string;
  error?: string;
}

/** The URL a director uses to reach their facility (sign-in bounces back here). */
export function facilityAccessUrl(): string {
  return `${window.location.origin}/pro/account`;
}

/**
 * Provision a facility + director in one step (plan 2.7, admin UI).
 *
 * 1. POST provision-facility Edge Function (service role creates auth user,
 *    org, membership, b2b_director role — direct-fetch pattern from
 *    useAdminStats.ts, NOT supabase.functions.invoke).
 * 2. Send the director their sign-in email (proven signInWithOtp pattern
 *    from orgInvites.ts — redirect lands them on /pro/account).
 *
 * Email failure does NOT undo the facility: the URL is shown either way.
 */
export async function provisionFacility(name: string, email: string): Promise<ProvisionResult> {
  if (isDevBypassMode()) {
    // Preview Role is a browser sandbox with no real session — provisioning
    // writes to the real database, which it must never do (AGENTS.md §4).
    return { ok: false, error: "dev_bypass" };
  }

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) {
      return { ok: false, error: "No active session" };
    }

    const res = await fetch(`${SUPABASE_URL}/functions/v1/provision-facility`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ name, email }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      console.warn("[FB-DEBUG] provisionFacility failed:", body?.error || res.status);
      return { ok: false, error: body?.error || `Request failed (${res.status})` };
    }

    // Sign-in email — same delivery path as faculty invites, but the
    // director lands on their facility, not the invite-accept page.
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: getOtpRedirectUrl("/pro/account"),
        data: { facility: name },
      },
    });
    if (otpError) {
      console.warn("[FB-DEBUG] provisionFacility sign-in email failed:", otpError.message);
      return { ok: true, userReused: !body.user_created, emailError: otpError.message };
    }

    return { ok: true, userReused: !body.user_created };
  } catch (err) {
    console.warn("[FB-DEBUG] provisionFacility threw:", err);
    return { ok: false, error: (err as Error).message };
  }
}
