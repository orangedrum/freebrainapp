/**
 * ReferralClaim — public referral landing (Phase 4, mirrors ProductShift's
 * /referral-claim): a referred director arrives with ?ref=CODE, we save
 * the code (survives the magic-link round-trip), attach it by email where
 * possible, and send the magic link into org setup with the ref preserved
 * in the redirect URL. Already-members can't claim (signed-in check here;
 * server-side attribution sanity lands with checkout in 4.2).
 */
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Gift, ArrowRight, CheckCircle2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { getOtpRedirectUrl } from "@/lib/otpRedirect";
import { captureReferralFromUrl, referByEmail, savePendingReferral } from "@/lib/referralCapture";

export default function ReferralClaim() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const refCode = searchParams.get("ref");

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isExistingMember, setIsExistingMember] = useState(false);

  // No code → nowhere meaningful to land (mirror ProductShift).
  useEffect(() => {
    if (!refCode) navigate("/", { replace: true });
  }, [refCode, navigate]);

  // Persist the code immediately (survives tab close / magic-link detour).
  useEffect(() => {
    captureReferralFromUrl();
  }, []);

  // Eligibility (signed-in case): existing org members can't claim a referral.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase
      .from("org_memberships")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data) setIsExistingMember(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!refCode) return;
    setLoading(true);
    setError(null);

    savePendingReferral(refCode);
    referByEmail(email);

    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: getOtpRedirectUrl(
          `/pro/account/setup?ref=${encodeURIComponent(refCode)}`
        ),
      },
    });
    setLoading(false);
    if (otpError) {
      setError(otpError.message);
      return;
    }
    setSent(true);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md border-primary/20 shadow-md">
        <CardContent className="p-6 sm:p-8 text-center space-y-6">
          {sent ? (
            <>
              <div className="flex justify-center">
                <div className="p-4 rounded-full bg-success/15">
                  <CheckCircle2 className="h-12 w-12 text-success" />
                </div>
              </div>
              <h1 className="text-2xl font-heading font-bold">
                {t("referralClaim.sentTitle", "Check your email")}
              </h1>
              <p className="text-muted-foreground">
                {t(
                  "referralClaim.sentDesc",
                  "We sent you a magic link to finish setting up your facility."
                )}
              </p>
            </>
          ) : isExistingMember ? (
            <>
              <div className="flex justify-center">
                <div className="p-4 rounded-full bg-primary/15">
                  <Gift className="h-12 w-12 text-primary" />
                </div>
              </div>
              <h1 className="text-2xl font-heading font-bold">
                {t("referralClaim.title", "You've been referred to FreeBrain Pro")}
              </h1>
              <p className="text-muted-foreground">
                {t(
                  "referralClaim.alreadyMember",
                  "You're already part of a FreeBrain Pro organization, so this referral can't be applied."
                )}
              </p>
            </>
          ) : (
            <>
              <div className="flex justify-center">
                <div className="p-4 rounded-full bg-primary/15">
                  <Gift className="h-12 w-12 text-primary" />
                </div>
              </div>
              <h1 className="text-2xl font-heading font-bold">
                {t("referralClaim.title", "You've been referred to FreeBrain Pro")}
              </h1>
              <p className="text-muted-foreground">
                {t(
                  "referralClaim.intro",
                  "Enter your work email to set up your facility account. Your referral will be applied automatically."
                )}
              </p>
              <form onSubmit={handleSubmit} className="space-y-4 text-left">
                <div className="space-y-2">
                  <Label htmlFor="referral-claim-email">
                    {t("referralClaim.emailLabel", "Work email")}
                  </Label>
                  <Input
                    id="referral-claim-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
                {error && (
                  <p className="text-sm text-destructive" role="alert">
                    {error}
                  </p>
                )}
                <Button
                  type="submit"
                  size="lg"
                  className="w-full h-12 text-base font-bold active:scale-[0.98] transition-transform"
                  disabled={loading || !refCode}
                >
                  {t("referralClaim.cta", "Send magic link")}
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
