import React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { CheckinStatus } from "./useCheckInData";
import type { CheckInPerspective } from "./CheckInFlow";
import { SymptomMovementChart } from "@/components/shared/SymptomMovementChart";

interface CheckInReviewStepProps {
  checkinStatus: CheckinStatus;
  videoChoice: "followed" | "own" | "both" | null;
  /** Title of the exact video followed (plan 3.1 follow-up) — shown in
   *  the summary when a video was part of the session. */
  videoTitle?: string | null;
  /** Resident whose history the Review & Compare chart reads. */
  userId?: string;
  /** Today's movement minutes for the compare chart's current point. */
  currentMovementMinutes?: number;
  userSymptoms: string[];
  symptomLevels: Record<string, number>;
  isLoading: boolean;
  onBack: () => void;
  onSubmit: (e?: React.FormEvent) => void;
  perspective?: CheckInPerspective;
}

export const CheckInReviewStep: React.FC<CheckInReviewStepProps> = ({
  checkinStatus,
  videoChoice,
  videoTitle,
  userId,
  currentMovementMinutes,
  userSymptoms,
  symptomLevels,
  isLoading,
  onBack,
  onSubmit,
  perspective = "self",
}) => {
  const { t } = useTranslation();
  const pfx = perspective === "proxy" ? "proxy." : "";

  // Review & Compare current point: today's pending symptoms (average,
  // same math as the chart's Tier-1 interlace) + movement minutes.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const currentValues = userSymptoms.map((s) => symptomLevels[s] ?? 0);
  const currentSeverity =
    currentValues.length > 0
      ? currentValues.reduce((a, b) => a + b, 0) / currentValues.length
      : 5;

  return (
    <form onSubmit={onSubmit} className="space-y-4 sm:space-y-6 animate-in fade-in slide-in-from-right-4">
      {/* Split screen (plan 3.1 follow-up): Summary left, Review & Compare
          right on wider screens; stacked on phones. The action bar is
          sticky at the bottom of the sheet scroll area so the primary
          CTA is ALWAYS visible without scrolling — users don't scroll.
          Mobile heights are compact so both panels fit one screen. */}
      <div className="grid gap-4 sm:gap-6 md:grid-cols-2 items-start">
      <div className="bg-muted/30 p-4 sm:p-6 rounded-2xl border-2">
        <h4 className="font-bold text-xl mb-4">{t("checkin.summary", "Summary")}</h4>
        <div className="space-y-3">
          <div className="flex justify-between items-center border-b pb-2">
            <span className="text-muted-foreground">{t("checkin.statusLabel", "Status")}</span>
            <span className="font-bold capitalize">{checkinStatus?.replace("_", " ")}</span>
          </div>
          {checkinStatus === "moved" && (
            <div className="flex justify-between items-center border-b pb-2">
              <span className="text-muted-foreground">{t("checkin.activityLabel", "Activity")}</span>
              <span className="font-bold capitalize">
                {videoChoice === "followed"
                  ? t("checkin.followedVideo", "Followed Video")
                  : videoChoice === "both"
                    ? t("checkin.bothVideoOwn", "Both (Video & Own)")
                    : t("checkin.ownMovement", "Own Movement")}
              </span>
            </div>
          )}
          {checkinStatus === "moved" &&
            (videoChoice === "followed" || videoChoice === "both") &&
            videoTitle && (
              <div className="flex justify-between items-start gap-4 border-b pb-2">
                <span className="text-muted-foreground shrink-0">{t("checkin.videoLabel", "Video")}</span>
                <span className="font-medium text-right">{videoTitle}</span>
              </div>
            )}
          <div className="flex justify-between items-start pt-2">
            <span className="text-muted-foreground">{t("checkin.symptomsLabel", "Symptoms")}</span>
            <div className="text-right">
              {userSymptoms.map((s) => (
                <div key={s} className="text-sm">
                  <span className="font-medium">{s}:</span> {symptomLevels[s] ?? 0}/10
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Review & Compare: today (pending) against the last 3 check-ins,
          same chart as the dashboard insights (recentOnly view). */}
      <SymptomMovementChart
        userId={userId}
        title={t("checkin.reviewCompareTitle", "Review & Compare")}
        description={t(
          "checkin.reviewCompareDesc",
          "Today compared with your last 3 check-ins."
        )}
        recentOnly
        heightClass="h-36 md:h-64"
        currentPoint={{
          date: todayStr,
          displayDate: now.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
          movementMinutes: currentMovementMinutes ?? 0,
          symptomSeverity: currentSeverity,
        }}
      />
      </div>

      <div className="sticky bottom-0 bg-background/95 backdrop-blur pt-3 pb-2 flex flex-col sm:flex-row justify-center gap-4">
        <Button type="button" variant="ghost" className="h-14" onClick={onBack}>
          {t("checkin.goBack", "Go Back")}
        </Button>
        <Button type="submit" size="lg" className="h-14 min-w-[200px] font-bold text-lg" disabled={isLoading}>
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {t("common.loading")}
            </>
          ) : (
            t(`checkin.${pfx}lookingGood`, "Looking Good")
          )}
        </Button>
      </div>
    </form>
  );
};
