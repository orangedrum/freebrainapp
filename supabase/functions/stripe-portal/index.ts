// ──────────────────────────────────────────────────────────────
// stripe-portal → Supabase Edge Function (Phase 4.2)
//
// Creates a Stripe Billing Portal session for the caller's org so a
// director can update payment method / cancel / view invoices in
// Stripe's hosted UI. Auth: caller's JWT + org director role (same
// gate as stripe-create-checkout). Body: {} (org resolved server-side).
// Returns { url } for redirect.
// Secret: STRIPE_SECRET_KEY. Deploy: paste into Dashboard → Edge
// Functions → stripe-portal.
// ──────────────────────────────────────────────────────────────
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!stripeKey) {
    console.error("[FB-DEBUG] stripe-portal: STRIPE_SECRET_KEY not set");
    return jsonResponse({ error: "Billing is not configured" }, 500);
  }

  const service = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  const stripe = new Stripe(stripeKey);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return jsonResponse({ error: "Missing authorization" }, 401);
  const { data: { user } } = await service.auth.getUser(token);
  if (!user) return jsonResponse({ error: "Invalid session" }, 401);

  const { data: memberships } = await service
    .from("org_memberships")
    .select("org_id, role")
    .eq("user_id", user.id)
    .eq("status", "active");
  const director = (memberships || []).find((m: { role: string }) =>
    DIRECTOR_ROLES.includes(m.role)
  );
  if (!director) return jsonResponse({ error: "Only an org director can manage billing" }, 403);
  const orgId = director.org_id as string;

  const { data: subscription } = await service
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("org_id", orgId)
    .maybeSingle();
  if (!subscription?.stripe_customer_id) {
    return jsonResponse({ error: "No billing account yet — subscribe first" }, 400);
  }

  const origin = trustedOrigin(req);
  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.stripe_customer_id as string,
    return_url: `${origin}/pro/account`,
  });

  return jsonResponse({ url: session.url });
});
