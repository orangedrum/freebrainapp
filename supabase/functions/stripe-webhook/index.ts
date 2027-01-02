// ──────────────────────────────────────────────────────────────
// stripe-webhook → Supabase Edge Function (Phase 4.2)
//
// Receives Stripe events and mirrors them into subscriptions +
// invoices (service role writes; clients only SELECT — migrations
// 57/58). IDEMPOTENT BY CONSTRUCTION: every write is an upsert keyed
// on UNIQUE(org_id) / UNIQUE(stripe_subscription_id) /
// UNIQUE(stripe_invoice_id), so Stripe re-delivering the same event
// converges to the same rows — replaying this handler is harmless.
//
// Org resolution order: subscription metadata.org_id (stamped at
// checkout creation) → existing subscriptions row by
// stripe_subscription_id → by stripe_customer_id. Unresolvable orgs
// log a loud [FB-DEBUG] error and return 200 (no retry storms on
// foreign/test events); signature failures return 400; handler
// crashes return 500 so Stripe retries transient DB errors.
//
// Secret: STRIPE_WEBHOOK_SECRET (whsec_… from the endpoint created in
// the FreeBrain Stripe account, test mode for now).
// Deploy: paste into Dashboard → Edge Functions → stripe-webhook.
// ──────────────────────────────────────────────────────────────
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";

const STATUS_MAP: Record<string, string> = {
  trialing: "trialing",
  active: "active",
  past_due: "past_due",
  canceled: "canceled",
  incomplete: "incomplete",
  incomplete_expired: "canceled",
  unpaid: "unpaid",
  paused: "past_due",
};

type ServiceClient = ReturnType<typeof createClient>;

function epochSecondsToIso(value: number | undefined | null): string | null {
  if (!value) return null;
  return new Date(value * 1000).toISOString();
}

async function resolveOrgId(
  service: ServiceClient,
  sub: Stripe.Subscription
): Promise<string | null> {
  const fromMetadata = sub.metadata?.org_id;
  if (fromMetadata) return fromMetadata;

  const bySubscription = await service
    .from("subscriptions")
    .select("org_id")
    .eq("stripe_subscription_id", sub.id)
    .maybeSingle();
  if (bySubscription.data?.org_id) return bySubscription.data.org_id as string;

  if (typeof sub.customer === "string") {
    const byCustomer = await service
      .from("subscriptions")
      .select("org_id")
      .eq("stripe_customer_id", sub.customer)
      .maybeSingle();
    if (byCustomer.data?.org_id) return byCustomer.data.org_id as string;
  }
  return null;
}

async function upsertSubscription(
  service: ServiceClient,
  orgId: string,
  sub: Stripe.Subscription
): Promise<void> {
  const item = sub.items?.data?.[0];
  const priceId = item?.price?.id ?? null;
  const periodStart = epochSecondsToIso(
    item?.current_period_start ?? (sub as { current_period_start?: number }).current_period_start
  );
  const periodEnd = epochSecondsToIso(
    item?.current_period_end ?? (sub as { current_period_end?: number }).current_period_end
  );

  const { error } = await service.from("subscriptions").upsert(
    {
      org_id: orgId,
      stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null,
      stripe_subscription_id: sub.id,
      status: STATUS_MAP[sub.status] ?? "incomplete",
      price_id: priceId,
      current_period_start: periodStart,
      current_period_end: periodEnd,
      cancel_at_period_end: !!sub.cancel_at_period_end,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "org_id" }
  );
  if (error) {
    console.error(
      `[FB-DEBUG] stripe-webhook: subscription upsert failed for org ${orgId} sub ${sub.id}:`,
      error.message
    );
    throw error;
  }
  console.warn(
    `[FB-DEBUG] stripe-webhook: subscription mirrored org=${orgId} sub=${sub.id} status=${sub.status}`
  );
}

async function upsertInvoice(
  service: ServiceClient,
  stripe: Stripe,
  invoice: Stripe.Invoice
): Promise<void> {
  const subscriptionId =
    typeof invoice.subscription === "string"
      ? invoice.subscription
      : invoice.subscription?.id ?? null;
  if (!subscriptionId) return;

  let orgId: string | null = null;
  const bySub = await service
    .from("subscriptions")
    .select("org_id")
    .eq("stripe_subscription_id", subscriptionId)
    .maybeSingle();
  orgId = (bySub.data?.org_id as string) || null;

  if (!orgId && typeof invoice.customer === "string") {
    const byCustomer = await service
      .from("subscriptions")
      .select("org_id")
      .eq("stripe_customer_id", invoice.customer)
      .maybeSingle();
    orgId = (byCustomer.data?.org_id as string) || null;
  }

  if (!orgId) {
    // The subscription row may not exist yet (invoice raced ahead of the
    // subscription-created event). Fetching the subscription resolves org
    // from its metadata and mirroring it first keeps ordering safe.
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    const resolved = await resolveOrgId(service, sub);
    if (!resolved) {
      console.error(
        `[FB-DEBUG] stripe-webhook: invoice ${invoice.id} has unresolvable org (subscription ${subscriptionId}) — skipping`
      );
      return;
    }
    await upsertSubscription(service, resolved, sub);
    orgId = resolved;
  }

  const linePeriod = invoice.lines?.data?.[0]?.period;
  const { error } = await service.from("invoices").upsert(
    {
      org_id: orgId,
      stripe_invoice_id: invoice.id,
      status: invoice.status ?? "draft",
      amount_due: invoice.amount_due ?? 0,
      amount_paid: invoice.amount_paid ?? 0,
      currency: invoice.currency ?? "usd",
      hosted_invoice_url: invoice.hosted_invoice_url ?? null,
      invoice_pdf: invoice.invoice_pdf ?? null,
      period_start: epochSecondsToIso(linePeriod?.start) ?? epochSecondsToIso(invoice.period_start),
      period_end: epochSecondsToIso(linePeriod?.end) ?? epochSecondsToIso(invoice.period_end),
    },
    { onConflict: "stripe_invoice_id" }
  );
  if (error) {
    console.error(
      `[FB-DEBUG] stripe-webhook: invoice upsert failed for ${invoice.id}:`,
      error.message
    );
    throw error;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!webhookSecret || !stripeKey) {
    console.error("[FB-DEBUG] stripe-webhook: STRIPE_WEBHOOK_SECRET / STRIPE_SECRET_KEY not set");
    return new Response("Billing not configured", { status: 500 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  const payload = await req.text();
  const stripe = new Stripe(stripeKey);

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, webhookSecret);
  } catch (err) {
    console.error("[FB-DEBUG] stripe-webhook: signature verification failed:", err);
    return new Response("Invalid signature", { status: 400 });
  }

  const service = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const orgId = session.metadata?.org_id;
        if (session.subscription && orgId) {
          const subId =
            typeof session.subscription === "string" ? session.subscription : session.subscription.id;
          const sub = await stripe.subscriptions.retrieve(subId);
          await upsertSubscription(service, orgId, sub);
        } else {
          console.warn(
            `[FB-DEBUG] stripe-webhook: checkout.session.completed without org/subscription (session ${session.id}) — ignoring`
          );
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const orgId = await resolveOrgId(service, sub);
        if (!orgId) {
          console.error(
            `[FB-DEBUG] stripe-webhook: unresolvable org for subscription ${sub.id} — skipping`
          );
          break;
        }
        await upsertSubscription(service, orgId, sub);
        break;
      }
      case "invoice.paid":
      case "invoice.payment_failed":
      case "invoice.created":
      case "invoice.finalized": {
        await upsertInvoice(service, stripe, event.data.object as Stripe.Invoice);
        break;
      }
      default:
        break;
    }
  } catch (err) {
    console.error(`[FB-DEBUG] stripe-webhook: handler failed for ${event.type}:`, err);
    return new Response("Webhook handler error", { status: 500 });
  }

  return new Response(JSON.stringify({ received: true, id: event.id }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
