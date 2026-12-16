import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Building2, ArrowRight, ClipboardCheck, LineChart, UserPlus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { markB2bWelcomeSeen } from "@/features/pro/onboarding/b2bWelcomeFlag";

/**
 * B2bWelcome — what a FreeBrain Pro member sees instead of consumer onboarding.
 *
 * A faculty/trainer seat arrives through `accept_org_invite()` (migration 64),
 * which already proves who they are: their email, the organization, the role.
 * There is no consumer profile to fill in, so the role-selection → condition →
 * profile funnel is wrong for them — this is the Pro equivalent of the invited
 * BrainLover flow: show WHO you joined, then HOW the platform works.
 *
 * Two states, explicit rather than `step === N` arithmetic, and the whole flow
 * is gated at the orchestrator/route level (App.tsx + ProDashboard), never
 * inside a step component — AGENTS.md §8.
 *
 * How it is reached:
 *   accept invite  → /pro/account/welcome   (ProJoin, replace)
 *   never seen it  → /pro/account/welcome   (ProDashboard redirect)
 *   finished       → localStorage flag → straight to the dashboard
 */

type WelcomeStep = "context" | "how_it_works";

const STEPS: WelcomeStep[] = ["context", "how_it_works"];

export function B2bWelcome() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, userRole } = useAuth();
  const { org } = useCurrentOrg();

  const [step, setStep] = useState<WelcomeStep>("context");
  const stepIndex = STEPS.indexOf(step);
  const isLastStep = stepIndex === STEPS.length - 1;

  const finish = () => {
    if (user) markB2bWelcomeSeen(user.id);
    navigate("/pro/account", { replace: true });
  };

  const advance = () => {
    if (isLastStep) {
      finish();
      return;
    }
    setStep(STEPS[stepIndex + 1]);
  };

  const orgName = org?.name ?? t("proWelcome.unknownOrg", "your organization");
  const roleLabel = t(`roles.${userRole ?? ""}`, userRole ?? "");

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-20">
      <div className="flex items-center gap-3">
        <Building2 className="h-8 w-8 text-primary" />
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("proWelcome.eyebrow", "FreeBrain Pro")}
          </p>
          <h1 className="text-3xl font-heading font-bold">
            {step === "context"
              ? t("proWelcome.contextTitle", "You've joined an organization")
              : t("proWelcome.howTitle", "How the platform works")}
          </h1>
        </div>
      </div>

      {/* Step 1 — who did I join? The Pro counterpart of invited_context. */}
      {step === "context" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              {orgName}
            </CardTitle>
            <CardDescription>
              {t("proWelcome.contextBody", "Your seat in this organization is confirmed.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {t(
                "proWelcome.contextBody",
                "Your seat in this organization is confirmed. You can check residents in and see your organization's data."
              )}
            </p>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t("proWelcome.yourRole", "Your role:")}
              </span>
              <Badge variant="secondary">{roleLabel}</Badge>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2 — what does this do? Placeholder copy, per plan step 2.2 note. */}
      {step === "how_it_works" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <HowCard
            icon={<ClipboardCheck className="h-5 w-5 text-primary" />}
            title={t("proWelcome.how1Title", "Check residents in")}
            body={t(
              "proWelcome.how1Body",
              "Faculty record a daily check-in with each resident, right from the dashboard."
            )}
          />
          <HowCard
            icon={<LineChart className="h-5 w-5 text-primary" />}
            title={t("proWelcome.how2Title", "See your organization")}
            body={t(
              "proWelcome.how2Body",
              "Progress, streaks and points for every resident in one place."
            )}
          />
          <HowCard
            icon={<UserPlus className="h-5 w-5 text-primary" />}
            title={t("proWelcome.how3Title", "Grow your team")}
            body={t(
              "proWelcome.how3Body",
              "Directors invite faculty and trainers; everyone sees only their own organization."
            )}
          />
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {t("proWelcome.progress", "Step {{current}} of {{total}}", {
            current: stepIndex + 1,
            total: STEPS.length,
          })}
        </p>
        <Button type="button" onClick={advance} className="gap-2">
          {isLastStep
            ? t("proWelcome.finish", "Go to my organization")
            : t("proWelcome.continue", "Continue")}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function HowCard({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{body}</p>
      </CardContent>
    </Card>
  );
}
