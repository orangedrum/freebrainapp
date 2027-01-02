import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { CreditCard, Loader2, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { PRO_FEATURES } from "@/lib/featureFlags";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { getPendingReferral } from "@/lib/referralCapture";
import { STRIPE_TIERS, seatsForPacks, type StripeTier } from "./prices";
import { useSubscription } from "./useSubscription";

/**
 * SubscribeSection — director-only billing card (Phase 4, flag-gated).
 *
 * Renders null unless the stripe feature flag is on (Vercel env, OFF by
 * default — §13) and the caller is the org director (same gate as
 * ResidentSharingToggle). Subscribed orgs get Manage Billing (Stripe
 * portal); everyone else picks a seat-pack tier + quantity and is sent
 * to Stripe-hosted checkout via the stripe-create-checkout function.
 * The promotekit_referral captured at claim/signup rides along in
 * checkout metadata (ProductShift pattern).
 */
export function SubscribeSection() {
  const { t, i18n } = useTranslation();
  const { org } = useCurrentOrg();
  const { subscription, isLoading } = useSubscription(org?.id ?? null);
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const [selectedTierKey, setSelectedTierKey] = useState<StripeTier["key"]>("starter");
  const [packs, setPacks] = useState(1);
  const [isRedirecting, setIsRedirecting] = useState(false);

  if (!PRO_FEATURES.stripe) return null;
  if (!org || org.role !== "b2b_director") return null;

  const isActive =
    subscription?.status === "active" || subscription?.status === "trialing";
  const tier =
    STRIPE_TIERS.find((entry) => entry.key === selectedTierKey) ?? STRIPE_TIERS[0];
  const money = new Intl.NumberFormat(i18n.language, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  const totalUsd = tier.amountUsd * packs;
  const justSubscribed = searchParams.get("checkout") === "success";

  const handleSubscribe = async () => {
    setIsRedirecting(true);
    const { data, error } = await supabase.functions.invoke("stripe-create-checkout", {
      body: {
        price_id: tier.priceId,
        quantity: packs,
        promotekit_referral: getPendingReferral() || undefined,
      },
    });
    if (error || !data?.url) {
      console.warn("[FB-DEBUG] stripe-create-checkout invoke failed:", error?.message ?? data);
      toast({
        title: t("billing.errorTitle", "Couldn't start checkout"),
        description: t("billing.errorGeneric", "Please try again in a moment."),
        variant: "destructive",
      });
      setIsRedirecting(false);
      return;
    }
    window.location.href = data.url as string;
  };

  const handleManageBilling = async () => {
    setIsRedirecting(true);
    const { data, error } = await supabase.functions.invoke("stripe-portal", { body: {} });
    if (error || !data?.url) {
      console.warn("[FB-DEBUG] stripe-portal invoke failed:", error?.message ?? data);
      toast({
        title: t("billing.errorTitle", "Couldn't start checkout"),
        description: t("billing.errorGeneric", "Please try again in a moment."),
        variant: "destructive",
      });
      setIsRedirecting(false);
      return;
    }
    window.location.href = data.url as string;
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <CreditCard className="h-4 w-4 text-gold" />
          {t("billing.title", "FreeBrain Pro subscription")}
        </CardTitle>
        <CardDescription>
          {t("billing.subtitle", "Per-seat pricing for your facility. Larger packs cost less per seat.")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {justSubscribed && (
          <p className="flex items-center gap-2 text-sm font-medium text-success">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {t("billing.successNotice", "Welcome aboard — your subscription is being activated.")}
          </p>
        )}

        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("billing.loading", "Checking your subscription…")}
          </p>
        ) : isActive ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t("billing.activeDesc", "Your subscription is active. Manage your plan, payment method, and invoices in Stripe.")}
            </p>
            <Button
              onClick={handleManageBilling}
              disabled={isRedirecting}
              className="active:scale-[0.98] transition-transform"
            >
              {isRedirecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("billing.manageCta", "Manage billing")}
            </Button>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {STRIPE_TIERS.map((entry) => {
                const selected = entry.key === tier.key;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => setSelectedTierKey(entry.key)}
                    aria-pressed={selected}
                    className={
                      "rounded-xl border-2 p-4 text-left transition-all active:scale-[0.98] " +
                      (selected
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/50")
                    }
                  >
                    <div className="font-bold">{t(`billing.${entry.key}Name`)}</div>
                    <div className="text-lg font-extrabold text-primary">
                      {money.format(entry.amountUsd)}
                      <span className="text-xs font-medium text-muted-foreground">
                        {" "}
                        {t("billing.perMonth", "/mo")}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {t("billing.seatsIncluded", {
                        count: entry.seatsPerPack,
                        defaultValue: "{{count}} seats included",
                      })}
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {t(`billing.${entry.key}Desc`)}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-medium" htmlFor="billing-packs">
                {t("billing.packsLabel", "Seat packs")}
              </label>
              <input
                id="billing-packs"
                type="number"
                min={1}
                max={100}
                value={packs}
                onChange={(e) => {
                  const next = Math.floor(Number(e.target.value));
                  setPacks(Number.isFinite(next) ? Math.min(100, Math.max(1, next)) : 1);
                }}
                className="w-20 rounded-md border bg-background px-2 py-1.5 text-sm"
              />
              <span className="text-sm text-muted-foreground">
                {t("billing.totalSeats", {
                  count: seatsForPacks(tier, packs),
                  defaultValue: "{{count}} seats total",
                })}{" "}
                · {money.format(totalUsd)}
                {t("billing.perMonth", "/mo")}
              </span>
            </div>

            <Button
              onClick={handleSubscribe}
              disabled={isRedirecting}
              className="active:scale-[0.98] transition-transform"
            >
              {isRedirecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("billing.subscribeCta", "Subscribe")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
