import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CreditCard, FileText, Share2 } from "lucide-react";
import type { AdminStats } from "@/features/admin/useAdminStats";

interface Props {
  stats: AdminStats;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString();
}

function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/**
 * AdminBillingSection — platform-admin view of Pro billing + referrals
 * (Phase 4): per-org subscription status (mirrored by stripe-webhook),
 * recent invoices, and referral counts. Renders null until the extended
 * admin-stats function is deployed (fields are optional by design).
 */
export function AdminBillingSection({ stats }: Props) {
  const { t } = useTranslation();

  if (!stats.orgSubscriptions && !stats.recentInvoices && !stats.referralStats) {
    return null;
  }

  const subscriptions = stats.orgSubscriptions ?? [];
  const invoices = stats.recentInvoices ?? [];
  const referrals = stats.referralStats ?? { codes: null, attributions: null };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <CreditCard className="h-4 w-4 text-gold" />
          {t("adminDash.billingTitle", "Billing & referrals")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Per-org subscriptions */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t("adminDash.billingSubsTitle", "Organization subscriptions")}</h3>
          {subscriptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("adminDash.noSubscriptions", "No subscriptions yet.")}</p>
          ) : (
            <div className="space-y-1.5">
              {subscriptions.map((sub) => (
                <div
                  key={sub.org_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 px-3 py-2 text-sm"
                >
                  <span className="font-medium">{sub.org_name}</span>
                  <span className="text-muted-foreground">
                    {sub.status}
                    {sub.current_period_end && (
                      <> · {t("adminDash.colPeriodEnd", "renews")} {formatDate(sub.current_period_end)}</>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent invoices */}
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileText className="h-4 w-4 text-muted-foreground" />
            {t("adminDash.billingInvoicesTitle", "Recent invoices")}
          </h3>
          {invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("adminDash.noInvoices", "No invoices yet.")}</p>
          ) : (
            <div className="space-y-1.5">
              {invoices.map((inv, idx) => (
                <div
                  key={inv.stripe_invoice_id ?? `${inv.org_id}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 px-3 py-2 text-sm"
                >
                  <span className="font-medium">{inv.org_name}</span>
                  <span className="text-muted-foreground">
                    {formatDate(inv.created_at)} · {inv.status} ·{" "}
                    <span className="font-semibold text-foreground">
                      {formatMoney(inv.amount_paid || inv.amount_due, inv.currency)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Referral counts (attributions populate when the
            promotekit-webhook ships on a Pro plan — Phase 4.4). */}
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Share2 className="h-4 w-4 text-muted-foreground" />
            {t("adminDash.billingReferralsTitle", "Referrals")}
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg border border-border/50 p-3">
              <div className="text-2xl font-heading font-bold">{referrals.codes ?? "—"}</div>
              <div className="text-xs text-muted-foreground">{t("adminDash.codesCount", "Affiliate codes")}</div>
            </div>
            <div className="rounded-lg border border-border/50 p-3">
              <div className="text-2xl font-heading font-bold">{referrals.attributions ?? "—"}</div>
              <div className="text-xs text-muted-foreground">{t("adminDash.attributionsCount", "Attributions")}</div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t(
              "adminDash.referralsNote",
              "Tracking script captures referrals at signup; automatic credit attribution arrives with the PromoteKit Pro webhook."
            )}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
