// ──────────────────────────────────────────────────────────────
// stripe-create-checkout → Supabase Edge Function (Phase 4.2)
//
// Creates a Stripe Checkout (subscription mode) for the caller's org.
// Auth: caller's Supabase JWT; only an org DIRECTOR may subscribe
// (org_memberships.role = 'b2b_director', legacy alias accepted on read).
// Body: { price_id, quantity? (seat packs), promotekit_referral? }
//   - price_id must be in ALLOWED_PRICES (below) — never client-trusted.
//   - quantity is PACKS (1 pack = the price's seat bundle), 1..100.
//   - promotekit_referral comes from the client capture helper
//     (src/lib/referralCapture.ts) and lands in session + subscription
//     metadata — the ProductShift pattern, verbatim.
// Writes stripe_customer_id onto the org's subscriptions row (service
// role) so stripe-portal can find it before the first webhook lands.
// Secret: STRIPE_SECRET_KEY (Supabase Edge Function secrets, dashboard).
// Deploy: paste into Dashboard → Edge Functions → stripe-create-checkout.
// ──────────────────────────────────────────────────────────────
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Test-mode price IDs for the FreeBrain Pro account (created 2027-01-01).
// GO-LIVE: replace with the live-mode price IDs of the same 3 prices —
// ids come from Stripe, this map is the only place they live server-side.
const ALLOWED_PRICES: Record<string, { tier: string; seatsPerPack: number }> = {
  price_1UtVZyPRNyKsWRtEB5neqAp8: { tier: "starter", seatsPerPack: 10 },
  price_1UtVlgPRNyKsWRtEMnLv0cHU: { tier: "growth", seatsPerPack: 25 },
  price_1UtVmoPRNyKsWRtEomIaoly3: { tier: "scale", seatsPerPack: 50 },
};

const MAX_PACKS = 100;
const DIRECTOR_ROLES = ["b2b_director", "brainlover_pro_director"];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function trustedOrigin(req: Request): string {
  const origin = req.headers.get("origin") || "";
  try {
    const host = new URL(origin).hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".vercel.app") ||
      host.endsWith(".freethebrains.com") ||
      host === "app.freethebrains.com"
    ) {
      return origin;
    }
  } catch {
    // fall through to production default
  }
  return "https://app.freethebrains.com";
}

function sanitizeReferral(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().slice(0, 128);
  return /^[A-Za-z0-9_-]+$/.test(trimmed) ? trimmed : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!stripeKey) {
    console.error("[FB-DEBUG] stripe-create-checkout: STRIPE_SECRET_KEY not set");
    return jsonResponse({ error: "Billing is not configured" }, 500);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const service = createClient(supabaseUrl, serviceKey);
  const stripe = new Stripe(stripeKey);

  // ── Authn: caller's JWT ──
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return jsonResponse({ error: "Missing authorization" }, 401);
  const { data: { user } } = await service.auth.getUser(token);
  if (!user) return jsonResponse({ error: "Invalid session" }, 401);

  // ── Body validation ──
  let body: { price_id?: string; quantity?: number; promotekit_referral?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }
  const tierInfo = body.price_id ? ALLOWED_PRICES[body.price_id] : undefined;
  if (!body.price_id || !tierInfo) {
    return jsonResponse({ error: "Unknown price" }, 400);
  }
  const packs = Number.isInteger(body.quantity) && (body.quantity as number) > 0
    ? Math.min(body.quantity as number, MAX_PACKS)
    : 1;
  const seats = packs * tierInfo.seatsPerPack;
  const promotekitReferral = sanitizeReferral(body.promotekit_referral);

  // ── Authz: caller's org + director role ──
  const { data: memberships } = await service
    .from("org_memberships")
    .select("org_id, role")
    .eq("user_id", user.id)
    .eq("status", "active");
  const director = (memberships || []).find((m: { role: string }) =>
    DIRECTOR_ROLES.includes(m.role)
  );
  if (!director) return jsonResponse({ error: "Only an org director can subscribe" }, 403);
  const orgId = director.org_id as string;

  // ── Existing subscription / customer ──
  const { data: existing } = await service
    .from("subscriptions")
    .select("stripe_customer_id, status")
    .eq("org_id", orgId)
    .maybeSingle();
  if (existing && (existing.status === "active" || existing.status === "trialing")) {
    return jsonResponse({ error: "Organization already has an active subscription" }, 409);
  }

  let customerId = existing?.stripe_customer_id as string | null;
  if (!customerId) {
    const { data: org } = await service
      .from("organizations")
      .select("name")
      .eq("id", orgId)
      .maybeSingle();
    const customer = await stripe.customers.create({
      email: user.email,
      name: (org?.name as string) || undefined,
      metadata: { org_id: orgId },
    });
    customerId = customer.id;
    const { error: upsertError } = await service
      .from("subscriptions")
      .upsert(
        { org_id: orgId, stripe_customer_id: customerId, status: "none" },
        { onConflict: "org_id" }
      );
    if (upsertError) {
      console.error("[FB-DEBUG] stripe-create-checkout: customer attach failed:", upsertError.message);
    }
  }

  const origin = trustedOrigin(req);
  const metadata: Record<string, string> = {
    org_id: orgId,
    tier: tierInfo.tier,
    seats: String(seats),
    purchased_by: user.id,
  };
  if (promotekitReferral) metadata.promotekit_referral = promotekitReferral;

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: body.price_id, quantity: packs }],
    subscription_data: { metadata },
    metadata,
    success_url: `${origin}/pro/account?checkout=success`,
    cancel_url: `${origin}/pro/account?checkout=canceled`,
  });

  return jsonResponse({ url: session.url, checkout_session_id: session.id });
});
