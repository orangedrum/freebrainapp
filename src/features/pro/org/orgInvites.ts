import { supabase } from "@/lib/supabase";
import { getOtpRedirectUrl } from "@/lib/otpRedirect";
import { isDevBypassMode } from "@/lib/devBypass";

/**
 * orgInvites — FreeBrain Pro seat invites (PRO_B2B_PLAN step 2.2).
 *
 * Single source of truth for "how does a director bring a faculty seat in".
 * Every caller goes through here; there is no second invite path.
 *
 * Two sides, one table (`org_invites`, migration 64):
 *   - the DIRECTOR creates and revokes invites (RLS: `is_org_director`)
 *   - the INVITEE lists their own and accepts (RLS: own email only)
 *
 * Acceptance is a single RPC — `accept_org_invite()` — because it has to be
 * atomic: prove the email, create the membership, write the app-wide
 * `user_roles` row, and consume the invite so it cannot be replayed. Doing
 * that as separate client writes leaves half-accepted invites, and doing it
 * via RLS would let an invitee edit their own membership's `role`. See the
 * header of migration 64 for the full reasoning.
 *
 * Email delivery reuses the app's existing magic-link pattern
 * (`signInWithOtp` + `getOtpRedirectUrl`) — no new Edge Function, and no
 * token in the URL: after the link lands, the pending invite is looked up by
 * the authenticated JWT's email. Long tokens in URLs are exactly the class of
 * thing that breaks Safari/mail handoffs first (AGENTS.md §12.5).
 */

export type OrgInviteRole = "b2b_faculty" | "b2b_trainer";
export type OrgInviteStatus = "pending" | "accepted" | "revoked";

export interface OrgInvite {
  id: string;
  org_id: string;
  email: string;
  role: OrgInviteRole;
  status: OrgInviteStatus;
  invited_by: string | null;
  created_at: string;
}

/** An invite enriched with the org's display name (invitee side). */
export interface PendingInvite extends OrgInvite {
  org_name: string | null;
}

export interface InviteResult {
  ok: boolean;
  error?: string;
}

export interface AcceptResult extends InviteResult {
  orgId?: string;
  orgName?: string;
  role?: string;
}

/** Minimal shape of an `org_invites` row as PostgREST returns it. */
type InviteRow = Omit<OrgInvite, "role" | "status"> & { role: string; status: string };

const EMAIL_PATTERN = /\S+@\S+\.\S+/;

/** PostgREST returns enum columns as plain strings — narrow them once. */
function toInvite(row: InviteRow): OrgInvite {
  return { ...row, role: row.role as OrgInviteRole, status: row.status as OrgInviteStatus };
}

/** Normalise + validate a director-entered email. Returns null when unusable. */
export function normalizeInviteEmail(raw: string): string | null {
  const email = raw.toLowerCase().trim();
  return EMAIL_PATTERN.test(email) ? email : null;
}

/**
 * Create a seat invite and email the magic link.
 *
 * The row is written first so that even if the email fails, the director can
 * see the pending invite and resend — a lost email must not mean a lost seat.
 */
export async function createOrgInvite(params: {
  orgId: string;
  email: string;
  role: OrgInviteRole;
  orgName: string;
  /** Authenticated user id — passed in from `useAuth()` because the mock
   *  client's `auth.getUser()` returns null in dev-bypass mode. */
  invitedBy: string;
}): Promise<InviteResult> {
  const { orgId, role, orgName, invitedBy } = params;
  const email = normalizeInviteEmail(params.email);
  if (!email) return { ok: false, error: "invalid_email" };
  if (!invitedBy) return { ok: false, error: "not_authenticated" };

  const { error: insertError } = await (supabase.from("org_invites") as any).insert({
    org_id: orgId,
    email,
    role,
    invited_by: invitedBy,
    status: "pending",
  });

  if (insertError) {
    // UNIQUE (org_id, email) — an accepted member cannot be re-invited, and a
    // duplicate pending invite is already in flight.
    if (insertError.code === "23505") return { ok: false, error: "already_invited" };
    console.warn("[FB-DEBUG] createOrgInvite insert failed:", insertError.message);
    return { ok: false, error: insertError.message };
  }

  const sendResult = await sendInviteEmail(email, orgName);
  // The seat exists either way — surface the email problem without undoing it.
  return sendResult.ok ? { ok: true } : { ok: true, error: sendResult.error };
}

/** Send (or resend) the magic link that carries the invitee to /pro/join. */
export async function sendInviteEmail(email: string, orgName: string): Promise<InviteResult> {
  if (isDevBypassMode()) {
    // Dev-bypass: never emit a real email (AGENTS.md §4). The mode flag, not
    // the user id — the mock client's auth.getUser() returns null.
    console.warn("[FB-DEBUG] sendInviteEmail skipped (dev-bypass):", email);
    return { ok: true };
  }

  const redirectUrl = getOtpRedirectUrl("/pro/join");
  // Fail loud: this URL is the only part of the email our code controls. If
  // the link that arrives shows a DIFFERENT host, Supabase replaced it — the
  // origin is missing from Auth → URL Configuration → Redirect URLs, and it
  // falls back to the Site URL (production).
  console.warn("[FB-DEBUG] sendInviteEmail redirect requested:", redirectUrl);

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: redirectUrl,
      data: { org_name: orgName, invite_kind: "org_seat" },
    },
  });

  if (error) {
    console.warn("[FB-DEBUG] sendInviteEmail failed:", error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/** Director view: every invite for this org, newest first. */
export async function listOrgInvites(orgId: string): Promise<{ invites: OrgInvite[]; error?: string }> {
  const { data, error } = await (supabase.from("org_invites") as any)
    .select("id, org_id, email, role, status, invited_by, created_at")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });

  if (error) {
    console.warn("[FB-DEBUG] listOrgInvites failed:", error.message);
    return { invites: [], error: error.message };
  }
  return { invites: ((data ?? []) as InviteRow[]).map(toInvite) };
}

/** Director view: withdraw an invite so its link stops working. */
export async function revokeOrgInvite(inviteId: string): Promise<InviteResult> {
  const { error } = await (supabase.from("org_invites") as any)
    .update({ status: "revoked" })
    .eq("id", inviteId)
    .eq("status", "pending");

  if (error) {
    console.warn("[FB-DEBUG] revokeOrgInvite failed:", error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/**
 * Invitee view: what is waiting for this signed-in address.
 *
 * Two plain queries, not a PostgREST embed — the dev-bypass mock client has
 * no join support, and an embed silently returns rows without the nested
 * object (the same bug documented in useCurrentOrg).
 *
 * The email filter is applied CLIENT-SIDE as well as by RLS. RLS scopes to the
 * JWT email in production, but the mock has no RLS, and the caller's address
 * is the same fact either way — so both clients behave identically (AGENTS.md
 * §1, One Code Path) and one address can never see another's invitations.
 */
export async function listMyPendingInvites(viewerEmail: string): Promise<{ invites: PendingInvite[]; error?: string }> {
  const viewer = viewerEmail.toLowerCase().trim();
  if (!viewer) return { invites: [] };

  const { data, error } = await (supabase.from("org_invites") as any)
    .select("id, org_id, email, role, status, invited_by, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error) {
    console.warn("[FB-DEBUG] listMyPendingInvites failed:", error.message);
    return { invites: [], error: error.message };
  }

  const invites = ((data ?? []) as InviteRow[])
    .map(toInvite)
    .filter((invite) => invite.email.toLowerCase() === viewer);
  if (invites.length === 0) return { invites: [] };

  const orgIds = [...new Set(invites.map((invite) => invite.org_id))];
  const { data: orgRows } = await (supabase.from("organizations") as any)
    .select("id, name")
    .in("id", orgIds);

  const nameById = new Map<string, string>(
    ((orgRows ?? []) as { id: string; name: string }[]).map((org) => [org.id, org.name])
  );

  return {
    invites: invites.map((invite) => ({ ...invite, org_name: nameById.get(invite.org_id) ?? null })),
  };
}

/** Invitee view: accept a seat. One RPC, all-or-nothing (migration 64). */
export async function acceptOrgInvite(inviteId: string): Promise<AcceptResult> {
  const { data, error } = await (supabase.rpc("accept_org_invite", {
    p_invite_id: inviteId,
  }) as any);

  if (error) {
    console.warn("[FB-DEBUG] acceptOrgInvite failed:", error.message);
    return { ok: false, error: error.message };
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | { invited_org_id?: string; invited_org_name?: string; invited_role?: string }
    | undefined;

  return {
    ok: true,
    orgId: row?.invited_org_id,
    orgName: row?.invited_org_name,
    role: row?.invited_role,
  };
}
