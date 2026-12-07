import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, Building2, CreditCard, CheckCircle2, Home } from "lucide-react";
import type { AdminStats } from "@/features/admin/useAdminStats";

interface Props {
  stats: AdminStats;
}

/** Headline counts: users, orgs, active subscriptions, today's check-ins. */
export function AdminStatsSection({ stats }: Props) {
  const { t } = useTranslation();
  const { totals } = stats;

  const cards = [
    { key: "users", label: t("adminDash.users", "Users"), value: totals.users, icon: Users },
    { key: "orgs", label: t("adminDash.orgs", "Organizations"), value: totals.organizations, icon: Building2 },
    { key: "subs", label: t("adminDash.activeSubs", "Active subscriptions"), value: totals.activeSubscriptions, icon: CreditCard },
    { key: "checkins", label: t("adminDash.todayCheckins", "Check-ins today"), value: totals.todayCheckins, icon: CheckCircle2 },
    { key: "managed", label: t("adminDash.managedCheckins", "Managed check-ins"), value: totals.managedCheckins, icon: Home },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("adminDash.statsTitle", "Stats")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {cards.map((card) => (
            <div key={card.key} className="rounded-lg border border-border/50 p-3">
              <card.icon className="h-4 w-4 text-muted-foreground" />
              <div className="mt-2 text-2xl font-heading font-bold">
                {card.value ?? "—"}
              </div>
              <div className="text-xs text-muted-foreground">{card.label}</div>
            </div>
          ))}
        </div>
        {stats.warnings.length > 0 && (
          <p className="mt-3 text-xs text-warning">
            {t("adminDash.warnings", "Partial data:") } {stats.warnings.join(" · ")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
