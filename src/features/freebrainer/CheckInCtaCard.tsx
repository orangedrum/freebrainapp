/**
 * CheckInCtaCard — the manual check-in door on the FreeBrainer dashboard
 * (plan 3.1 Frame 1: no more auto-pop-up). Shown when today has no
 * check-in yet, in the same slot KeepMovingCard occupies after check-in.
 * Tapping opens the full-screen check-in flow (CheckInModal).
 */
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles } from "lucide-react";

export function CheckInCtaCard({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();

  return (
    <Card className="border-primary/30 bg-primary/5 animate-in fade-in slide-in-from-bottom-2 duration-500">
      <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-3 flex-1">
          <div className="p-2.5 rounded-full bg-primary/15">
            <Sparkles className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h3 className="font-bold text-base">
              {t("checkin.ctaTitle", "Time to check in")}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t(
                "checkin.ctaDesc",
                "Move, rest, or support — a few minutes counts toward your streak."
              )}
            </p>
          </div>
        </div>
        <Button
          size="lg"
          onClick={onOpen}
          className="h-12 text-base font-bold shrink-0 active:scale-[0.97] transition-transform"
        >
          {t("checkin.ctaButton", "Check in now")}
        </Button>
      </CardContent>
    </Card>
  );
}
