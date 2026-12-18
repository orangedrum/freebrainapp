// ──────────────────────────────────────────────────────────────
// provision-facility → Supabase Edge Function (platform admin, v1)
//
// One call provisions a FreeBrain Pro facility (plan 2.7):
//   1. auth user     (auto-confirmed; reused if the email already exists)
//   2. organization  (created_by = the director)
//   3. org_memberships row (b2b_director, active)
//   4. user_roles row      (b2b_director — the app-wide role signal)
// with rollback (org deleted) if a later step fails, so a partial
// facility can never appear on the admin dashboard.
//
// Serves POST /functions/v1/provision-facility with EITHER credential:
//   1. Authorization: Bearer <ADMIN_SECRET_KEY>   (ops / curl)
//   2. Authorization: Bearer <user access token>  (the app — direct fetch
//      pattern proven in src/features/admin/useAdminStats.ts) where the
//      user has the 'admin' role in user_roles.
// Anything else → 401.
//
// The sign-in email is sent by the CLIENT after success (proven
// signInWithOtp pattern, src/features/pro/org/orgInvites.ts) because the
// redirect URL must be computed from the caller's origin.
//
// Required secret: none beyond the auto-set SUPABASE_URL /
// SUPABASE_SERVICE_ROLE_KEY (ADMIN_SECRET_KEY optional, same as
// admin-stats).
// ──────────────────────────────────────────────────────────────
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface RoleRow {
  user_id: string;
  role: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME_LENGTH = 80;

async function isAuthorized(authorization: string, serviceClient: ReturnType<typeof createClient>): Promise<boolean> {
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;

  // 1) Static ops secret (curl / automation)
  const secret = (Deno.env.get("ADMIN_SECRET_KEY") || "").trim();
  if (secret && token === secret) return true;

  // 2) Authenticated admin user (the app)
  const { data: { user } } = await serviceClient.auth.getUser(token);
  if (!user) return false;
  const { data: roles } = await serviceClient
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  return !!roles?.some((r: RoleRow) => r.role === "admin");
}

/** True when createUser failed only because the email is already registered. */
function isEmailAlreadyRegistered(error: unknown): boolean {
  const err = error as { code?: string; error_code?: string; message?: string };
  return (
    err?.code === "email_exists" ||
    err?.error_code === "email_exists" ||
    !!err?.message?.toLowerCase().includes("already been registered")
  );
}

/** Find an existing auth user's id by email (admin listUsers is paginated). */
async function findUserByEmail(
  serviceClient: ReturnType<typeof createClient>,
  email: string
): Promise<string | null> {
  const perPage = 100;
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await serviceClient.auth.admin.listUsers({ page, perPage });
    if (error) return null;
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match.id;
    if (page >= data.totalPages) return null;
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  try {
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
      { auth: { persistSession: false } }
    );

    if (!(await isAuthorized(req.headers.get("Authorization") || "", serviceClient))) {
      return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
    }

    const body = await req.json().catch(() => null);
    const email = String(body?.email ?? "").trim().toLowerCase();
    const name = String(body?.name ?? "").trim();

    if (!EMAIL_PATTERN.test(email)) {
      return Response.json({ error: "A valid director email is required" }, { status: 400, headers: corsHeaders });
    }
    if (!name || name.length > MAX_NAME_LENGTH) {
      return Response.json(
        { error: `Facility name is required (max ${MAX_NAME_LENGTH} characters)` },
        { status: 400, headers: corsHeaders }
      );
    }

    // 1) Director account — create, or reuse an existing one.
    let directorId: string;
    let userCreated = true;
    try {
      const { data, error } = await serviceClient.auth.admin.createUser({
        email,
        email_confirm: true,
      });
      if (error) throw error;
      directorId = data.user.id;
    } catch (err) {
      if (!isEmailAlreadyRegistered(err)) throw err;
      userCreated = false;
      const existingId = await findUserByEmail(serviceClient, email);
      if (!existingId) throw new Error(`Existing account for ${email} could not be loaded`);
      directorId = existingId;
    }

    // 2) Organization (created_by = the director — RLS bypassed via service role).
    const { data: org, error: orgError } = await serviceClient
      .from("organizations")
      .insert({ name, created_by: directorId })
      .select("id")
      .single();
    if (orgError) throw new Error(orgError.message);

    // 3) Membership — rollback the org if this fails (no partial facilities).
    const { error: membershipError } = await serviceClient.from("org_memberships").insert({
      org_id: org.id,
      user_id: directorId,
      role: "b2b_director",
      status: "active",
    });
    if (membershipError) {
      await serviceClient.from("organizations").delete().eq("id", org.id);
      throw new Error(membershipError.message);
    }

    // 4) App-wide role signal (multi-row table — only add when absent).
    const { data: existingRole } = await serviceClient
      .from("user_roles")
      .select("id")
      .eq("user_id", directorId)
      .eq("role", "b2b_director")
      .maybeSingle();
    if (!existingRole) {
      const { error: roleError } = await serviceClient
        .from("user_roles")
        .insert({ user_id: directorId, role: "b2b_director" });
      if (roleError) {
        await serviceClient.from("org_memberships").delete().eq("org_id", org.id);
        await serviceClient.from("organizations").delete().eq("id", org.id);
        throw new Error(roleError.message);
      }
    }

    return Response.json(
      { org_id: org.id, user_created: userCreated, email },
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("[FB-DEBUG] provision-facility failed:", err);
    return Response.json({ error: (err as Error).message }, { status: 500, headers: corsHeaders });
  }
});
