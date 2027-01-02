// ──────────────────────────────────────────────────────────────
// admin-stats → Supabase Edge Function (admin dashboard stats, v1)
//
// Serves GET/POST /functions/v1/admin-stats with EITHER credential:
//   1. Authorization: Bearer <ADMIN_SECRET_KEY>   (ops / curl)
//   2. Authorization: Bearer <user access token>  (the app — direct fetch
//      pattern proven in src/lib/pushNotify.ts) where the user has the
//      'admin' role in user_roles.
// Anything else → 401.
//
// Uses the service_role key (RLS bypass) to aggregate counts. Every query
// is settled individually so the function still answers with partial stats
// BEFORE migrations 55–62 are run (missing tables → warning, not 500).
//
// Required secret: ADMIN_SECRET_KEY (Supabase → Project Settings → Secrets)
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are auto-set by Supabase.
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

type Settled<T> = { ok: true; value: T; count: number | null } | { ok: false; warning: string };

/** Every auth user, paginated (admin-stats v1 capped at page 1 × 100). */
async function fetchAllAuthUsers(
  serviceClient: { auth: { admin: { listUsers: (opts: { page: number; perPage: number }) => Promise<{ data?: { users?: unknown; totalPages?: number }; error: unknown }> } } }
): Promise<{ data: { id: string; email?: string; created_at: string }[] | null; error: unknown }> {
  const users: { id: string; email?: string; created_at: string }[] = [];
  let lastError: unknown = null;
  for (let page = 1; page <= 20; page += 1) {
    const r = await serviceClient.auth.admin.listUsers({ page, perPage: 100 });
    if (r.error) {
      lastError = r.error;
      break;
    }
    users.push(...((r.data?.users as { id: string; email?: string; created_at: string }[] | undefined) ?? []));
    if (page >= (r.data?.totalPages ?? 1)) break;
  }
  // Partial success (some pages loaded) still answers with what we have.
  return { data: users, error: users.length === 0 ? lastError : null };
}

async function settle<T>(
  label: string,
  promise: PromiseLike<{ data: T | null; error: unknown; count?: number | null }>
): Promise<Settled<T>> {
  try {
    const { data, error, count } = await promise;
    if (error) return { ok: false, warning: `${label}: ${(error as Error).message}` };
    return { ok: true, value: (data ?? []) as T, count: count ?? null };
  } catch (err) {
    return { ok: false, warning: `${label}: ${(err as Error).message}` };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
    );

    if (!(await isAuthorized(req.headers.get("Authorization") || "", supabase))) {
      return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
    }

    const today = new Date().toISOString().slice(0, 10); // UTC date; ±1 day edge for Lisbon nights is acceptable for admin stats

    const [roleRows, orgs, subs, profileCount, todayCheckins, managedCheckins, recentCheckins, allUsers, orgSubsDetailed, recentInvoices, affiliateCodes, attributions] =
      await Promise.all([
        settle<RoleRow[]>("user_roles", supabase.from("user_roles").select("user_id, role")),
        settle<{ id: string; name: string; subscription_status: string; created_at: string }[]>(
          "organizations",
          supabase.from("organizations").select("id, name, subscription_status, created_at")
            .order("created_at", { ascending: false }).limit(20)
        ),
        settle<{ status: string }[]>("subscriptions", supabase.from("subscriptions").select("status")),
        settle<number>("profiles count", supabase.from("profiles").select("id", { count: "exact", head: true })),
        settle<number>("today check-ins", supabase.from("daily_checkins").select("id", { count: "exact", head: true })
          .eq("checkin_date", today)),
        settle<number>("managed check-ins", supabase.from("managed_checkins").select("id", { count: "exact", head: true })),
        settle<{ user_id: string; checkin_date: string; created_at: string }[]>(
          "recent check-ins",
          supabase.from("daily_checkins").select("user_id, checkin_date, created_at")
            .order("created_at", { ascending: false }).limit(10)
        ),
        settle<{ id: string; email?: string; created_at: string }[]>(
          "auth users",
          fetchAllAuthUsers(supabase)
        ),
        settle<{ org_id: string; status: string; price_id: string | null; current_period_end: string | null; stripe_customer_id: string | null }[]>(
          "org subscriptions",
          supabase.from("subscriptions").select("org_id, status, price_id, current_period_end, stripe_customer_id")
        ),
        settle<{ stripe_invoice_id: string | null; status: string; amount_paid: number; amount_due: number; currency: string; created_at: string; org_id: string }[]>(
          "recent invoices",
          supabase.from("invoices").select("stripe_invoice_id, status, amount_paid, amount_due, currency, created_at, org_id")
            .order("created_at", { ascending: false }).limit(15)
        ),
        settle<number>("affiliate codes", supabase.from("affiliate_codes").select("id", { count: "exact", head: true })),
        settle<number>("affiliate attributions", supabase.from("affiliate_attributions").select("id", { count: "exact", head: true })),
      ]);

    const warnings = [roleRows, orgs, subs, profileCount, todayCheckins, managedCheckins, recentCheckins, allUsers, orgSubsDetailed, recentInvoices, affiliateCodes, attributions]
      .filter((r): r is { ok: false; warning: string } => !r.ok)
      .map((r) => r.warning);

    // Users by role (a user may hold several roles → counted under each)
    const roleCounts = new Map<string, number>();
    if (roleRows.ok) {
      for (const row of roleRows.value) {
        roleCounts.set(row.role, (roleCounts.get(row.role) || 0) + 1);
      }
    }

    // All users with their roles merged in (newest first) — the admin Users
    // panel searches this list (plan: full user management, not a 50-row feed)
    const rolesByUser = new Map<string, string[]>();
    if (roleRows.ok) {
      for (const row of roleRows.value) {
        const list = rolesByUser.get(row.user_id) || [];
        list.push(row.role);
        rolesByUser.set(row.user_id, list);
      }
    }
    const users = allUsers.ok
      ? allUsers.value
          .slice()
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((u) => ({ id: u.id, email: u.email || "—", roles: rolesByUser.get(u.id) || [], created_at: u.created_at }))
      : [];

    const activeSubscriptions = subs.ok
      ? subs.value.filter((s) => s.status === "active" || s.status === "trialing").length
      : null;

    // Billing & referrals detail (Phase 4): per-org subscription rows and
    // recent invoices with org names merged in; referral counts stay null
    // until the promotekit-webhook writes attributions (Pro upgrade).
    const orgNameById = new Map<string, string>();
    if (orgs.ok) {
      for (const org of orgs.value) orgNameById.set(org.id, org.name);
    }
    const orgNameFor = (orgId: string) => orgNameById.get(orgId) || `${orgId.slice(0, 8)}…`;
    const orgSubscriptions = orgSubsDetailed.ok
      ? orgSubsDetailed.value.map((s) => ({
          org_id: s.org_id,
          org_name: orgNameFor(s.org_id),
          status: s.status,
          price_id: s.price_id,
          current_period_end: s.current_period_end,
          has_customer: !!s.stripe_customer_id,
        }))
      : [];
    const recentInvoicesList = recentInvoices.ok
      ? recentInvoices.value.map((inv) => ({ ...inv, org_name: orgNameFor(inv.org_id) }))
      : [];

    // NOTE: MRR is intentionally not computed here — no price amounts are
    // stored in the DB. Stripe's dashboard is the MRR source of truth.
    return Response.json(
      {
        usersByRole: [...roleCounts.entries()].map(([role, count]) => ({ role, count })),
        totals: {
          users: users.length,
          profiles: profileCount.ok ? profileCount.count : null,
          organizations: orgs.ok ? orgs.value.length : null,
          activeSubscriptions,
          todayCheckins: todayCheckins.ok ? todayCheckins.count : null,
          managedCheckins: managedCheckins.ok ? managedCheckins.count : null,
        },
        orgs: orgs.ok ? orgs.value : [],
        orgSubscriptions,
        recentInvoices: recentInvoicesList,
        referralStats: {
          codes: affiliateCodes.ok ? affiliateCodes.count : null,
          attributions: attributions.ok ? attributions.count : null,
        },
        users,
        recentCheckins: recentCheckins.ok ? recentCheckins.value : [],
        warnings,
      },
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[admin-stats] fatal:", err);
    return Response.json({ error: (err as Error).message }, { status: 500, headers: corsHeaders });
  }
});
