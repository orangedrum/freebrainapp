// ──────────────────────────────────────────────────────────────
// manage-users → Supabase Edge Function (platform admin + org directors)
//
// Actions:
//   list_members  { org_id }          director of org (or admin) → member
//                                     list with emails (auth.users is
//                                     unreadable from the client)
//   remove_member { org_id, user_id } director of org (or admin) → removes
//                                     the membership; deletes the account
//                                     ONLY when it is their only facility,
//                                     they own no facility, and they have
//                                     no personal (consumer) profile
//   update_email  { user_id, email }  platform admin → change a login email
//   delete_user   { user_id }         platform admin → full purge: owned
//                                     facilities (residents, check-ins,
//                                     invites, org row) + roles + profile
//                                     + the auth account
//   update_org    { org_id, name,
//                   director_email? } platform admin → rename a facility
//                                     and/or move the director's login to
//                                     a new email address
//   delete_org    { org_id }          platform admin → facility + residents
//                                     + check-ins + invites; member logins
//                                     are KEPT (delete them via delete_user)
//
// Safety rails (all actions): caller must be authenticated; admin actions
// require the 'admin' role; nobody can delete their own account; platform
// admins can never be deleted; remove_member can only touch members of the
// caller's own org.
//
// Adapted from product-shift-site `backend/src/admin.ts` (delete-users +
// invite-user handlers) — same copy+adapt rule as AGENTS.md §13.10:
// read-only source, rewritten for Supabase Edge Functions + RLS-aware
// authorization here.
//
// No secrets beyond the auto-set SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.
// ──────────────────────────────────────────────────────────────
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ServiceClient = ReturnType<typeof createClient>;

interface Caller {
  userId: string;
  isAdmin: boolean;
}

async function getCaller(authorization: string, serviceClient: ServiceClient): Promise<Caller | null> {
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data: { user } } = await serviceClient.auth.getUser(token);
  if (!user) return null;
  const { data: roles } = await serviceClient.from("user_roles").select("role").eq("user_id", user.id);
  const isAdmin = !!roles?.some((r: { role: string }) => r.role === "admin");
  return { userId: user.id, isAdmin };
}

async function isOrgDirector(serviceClient: ServiceClient, orgId: string, userId: string): Promise<boolean> {
  const { data } = await serviceClient
    .from("org_memberships")
    .select("id")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .eq("role", "b2b_director")
    .eq("status", "active")
    .maybeSingle();
  return !!data;
}

async function holdsAdminRole(serviceClient: ServiceClient, userId: string): Promise<boolean> {
  const { data } = await serviceClient.from("user_roles").select("role").eq("user_id", userId);
  return !!data?.some((r: { role: string }) => r.role === "admin");
}

/** A consumer profile means a real personal account — never destroyed here. */
async function hasConsumerProfile(serviceClient: ServiceClient, userId: string): Promise<boolean> {
  const { data } = await serviceClient.from("profiles").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}

async function remainingMemberships(serviceClient: ServiceClient, userId: string): Promise<number> {
  const { count } = await serviceClient
    .from("org_memberships")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return count ?? 0;
}

async function ownedOrgIds(serviceClient: ServiceClient, userId: string): Promise<string[]> {
  const { data } = await serviceClient.from("organizations").select("id").eq("created_by", userId);
  return (data ?? []).map((row: { id: string }) => row.id);
}

/** Delete every facility the user owns, org-scoped data first (org_id SET NULL FKs). */
async function deleteOwnedOrgs(serviceClient: ServiceClient, orgIds: string[]): Promise<{ residents: number; checkins: number }> {
  if (orgIds.length === 0) return { residents: 0, checkins: 0 };
  const countOf = async (table: string, column: string): Promise<number> => {
    const { count } = await serviceClient.from(table).select("id", { count: "exact", head: true }).in(column, orgIds);
    return count ?? 0;
  };
  const residents = await countOf("managed_freebrainers", "org_id");
  const checkins = await countOf("managed_checkins", "org_id");
  await serviceClient.from("managed_checkins").delete().in("org_id", orgIds);
  await serviceClient.from("caregiver_links").delete().in("org_id", orgIds); // org-owned resident links — no ghost rows
  await serviceClient.from("managed_freebrainers").delete().in("org_id", orgIds);
  await serviceClient.from("org_invites").delete().in("org_id", orgIds);
  // memberships / subscriptions / invoices / credits cascade on the org row.
  await serviceClient.from("organizations").delete().in("id", orgIds);
  return { residents, checkins };
}

/** Roles + profile + memberships + the auth account itself. */
async function purgeAccount(serviceClient: ServiceClient, userId: string): Promise<void> {
  await serviceClient.from("user_roles").delete().eq("user_id", userId);
  await serviceClient.from("profiles").delete().eq("user_id", userId);
  await serviceClient.from("org_memberships").delete().eq("user_id", userId);
  const { error } = await serviceClient.auth.admin.deleteUser(userId);
  if (error) throw new Error(`Account delete failed: ${error.message}`);
}

/** id→email map for the member list (one paginated pass, small scale). */
async function listUserEmails(serviceClient: ServiceClient): Promise<Map<string, string>> {
  const emails = new Map<string, string>();
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await serviceClient.auth.admin.listUsers({ page, perPage: 100 });
    if (error) break;
    for (const user of data.users) emails.set(user.id, user.email ?? "");
    if (page >= data.totalPages) break;
  }
  return emails;
}

function fail(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return fail("Method not allowed", 405);

  try {
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
      { auth: { persistSession: false } }
    );

    const caller = await getCaller(req.headers.get("Authorization") || "", serviceClient);
    if (!caller) return fail("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    const action = String(body?.action ?? "");

    if (action === "list_members") {
      const orgId = String(body?.org_id ?? "");
      if (!caller.isAdmin && !(await isOrgDirector(serviceClient, orgId, caller.userId))) {
        return fail("Only the facility director can list members", 403);
      }
      const { data: members, error } = await serviceClient
        .from("org_memberships")
        .select("user_id, role, status, created_at")
        .eq("org_id", orgId)
        .eq("status", "active")
        .order("created_at", { ascending: true });
      if (error) return fail(error.message, 500);
      const emails = await listUserEmails(serviceClient);
      return Response.json(
        {
          members: (members ?? []).map((m: { user_id: string; role: string; status: string; created_at: string }) => ({
            user_id: m.user_id,
            email: emails.get(m.user_id) ?? "—",
            role: m.role,
            status: m.status,
            joined_at: m.created_at,
          })),
        },
        { headers: corsHeaders }
      );
    }

    if (action === "remove_member") {
      const orgId = String(body?.org_id ?? "");
      const targetId = String(body?.user_id ?? "");
      if (!targetId || targetId === caller.userId) return fail("You cannot remove your own seat", 400);
      if (!caller.isAdmin && !(await isOrgDirector(serviceClient, orgId, caller.userId))) {
        return fail("Only the facility director can remove members", 403);
      }
      const { data: membership } = await serviceClient
        .from("org_memberships")
        .select("id")
        .eq("org_id", orgId)
        .eq("user_id", targetId)
        .maybeSingle();
      if (!membership) return fail("That person is not a member of this facility", 404);
      if (await holdsAdminRole(serviceClient, targetId)) return fail("Platform admin accounts cannot be removed", 403);

      // Full account deletion only when nothing else would be orphaned.
      const membershipsLeft = await remainingMemberships(serviceClient, targetId);
      const ownsOrg = (await ownedOrgIds(serviceClient, targetId)).length > 0;
      const isConsumer = await hasConsumerProfile(serviceClient, targetId);
      const deleteAccount = membershipsLeft <= 1 && !ownsOrg && !isConsumer;

      await serviceClient.from("org_memberships").delete().eq("org_id", orgId).eq("user_id", targetId);
      if (deleteAccount) {
        await purgeAccount(serviceClient, targetId);
      } else if (membershipsLeft <= 1) {
        // No facility left, but a personal account remains: drop the B2B role
        // so they stop landing on the Pro setup screen.
        await serviceClient.from("user_roles").delete().eq("user_id", targetId).neq("role", "admin");
      }
      return Response.json({ removed: true, account_deleted: deleteAccount }, { headers: corsHeaders });
    }

    if (action === "update_email") {
      if (!caller.isAdmin) return fail("Platform admin only", 403);
      const targetId = String(body?.user_id ?? "");
      const email = String(body?.email ?? "").trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) return fail("A valid email is required", 400);
      const { error } = await serviceClient.auth.admin.updateUserById(targetId, { email });
      if (error) return fail(error.message, 500);
      return Response.json({ updated: true, email }, { headers: corsHeaders });
    }

    if (action === "delete_user") {
      if (!caller.isAdmin) return fail("Platform admin only", 403);
      const targetId = String(body?.user_id ?? "");
      if (!targetId || targetId === caller.userId) return fail("You cannot delete your own account", 400);
      if (await holdsAdminRole(serviceClient, targetId)) return fail("Platform admin accounts cannot be deleted", 403);

      const orgIds = await ownedOrgIds(serviceClient, targetId);
      const { residents, checkins } = await deleteOwnedOrgs(serviceClient, orgIds);
      await purgeAccount(serviceClient, targetId);
      return Response.json(
        { deleted: true, orgs: orgIds.length, residents, checkins },
        { headers: corsHeaders }
      );
    }

    if (action === "update_org") {
      if (!caller.isAdmin) return fail("Platform admin only", 403);
      const orgId = String(body?.org_id ?? "");
      const name = String(body?.name ?? "").trim();
      const directorEmail = String(body?.director_email ?? "").trim().toLowerCase();
      if (!orgId) return fail("Facility id is required", 400);
      if (!name) return fail("A facility name is required", 400);
      const { data: org } = await serviceClient.from("organizations").select("id").eq("id", orgId).maybeSingle();
      if (!org) return fail("Facility not found", 404);

      const { error } = await serviceClient.from("organizations").update({ name }).eq("id", orgId);
      if (error) return fail(error.message, 500);

      // Optional: point the director's login at a new email address.
      let emailChanged = false;
      if (directorEmail) {
        if (!EMAIL_PATTERN.test(directorEmail)) return fail("A valid director email is required", 400);
        const { data: director } = await serviceClient
          .from("org_memberships")
          .select("user_id")
          .eq("org_id", orgId)
          .eq("role", "b2b_director")
          .eq("status", "active")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (!director) return fail("This facility has no director to update", 404);
        const { error: emailError } = await serviceClient.auth.admin.updateUserById(director.user_id, {
          email: directorEmail,
        });
        if (emailError) return fail(emailError.message, 500);
        emailChanged = true;
      }
      return Response.json({ updated: true, name, email_changed: emailChanged, director_email: directorEmail || null }, { headers: corsHeaders });
    }

    if (action === "delete_org") {
      if (!caller.isAdmin) return fail("Platform admin only", 403);
      const orgId = String(body?.org_id ?? "");
      if (!orgId) return fail("Facility id is required", 400);
      const { data: org } = await serviceClient.from("organizations").select("id").eq("id", orgId).maybeSingle();
      if (!org) return fail("Facility not found", 404);
      // Members keep their logins (their accounts are managed separately via
      // delete_user) — deleteOwnedOrgs cascades their memberships away with
      // the org row.
      const { residents, checkins } = await deleteOwnedOrgs(serviceClient, [orgId]);
      return Response.json({ deleted: true, residents, checkins }, { headers: corsHeaders });
    }

    return fail(`Unknown action: ${action}`, 400);
  } catch (err) {
    console.error("[FB-DEBUG] manage-users failed:", err);
    return fail((err as Error).message, 500);
  }
});
