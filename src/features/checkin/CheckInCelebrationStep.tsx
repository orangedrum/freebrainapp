import React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { BrainAvatar } from "@/components/shared/BrainAvatar";
import { CelebrationConfetti } from "@/hooks/useCelebration";
import type { CheckInPerspective } from "./CheckInFlow";

interface CheckInCelebrationStepProps {
  onContinue: () => void;
  perspective?: CheckInPerspective;
}

/**
 * Mid-flow celebration (plan 3.1 Frame 5) — shown after the Move path
 * completes (video finished or own-activity logged), before symptoms:
 * confetti + awake brain + a single "Go log symptoms" CTA. Mounted by the
 * step change itself (an event), so confetti fires once per completion.
 * Rest/Support paths skip this screen entirely (owner decision).
 */
export const CheckInCelebrationStep: React.FC<CheckInCelebrationStepProps> = ({
  onContinue,
  perspective = "self",
}) => {
  const { t } = useTranslation();
  const pfx = perspective === "proxy" ? "proxy." : "";

  return (
    <div className="flex flex-col items-center justify-center space-y-8 py-16 max-w-md mx-auto animate-in fade-in zoom-in duration-500">
      <CelebrationConfetti />
      <BrainAvatar state="awake" size={176} />
      <h3 className="text-2xl font-heading font-bold text-center text-primary">
        {t(
          `checkin.${pfx}greatJobHealthy`,
          perspective === "proxy"
            ? "Great Job Keeping Their Brain Healthy!"
            : "Great Job Keeping Your Brain Healthy!"
        )}
      </h3>
      <Button
        size="lg"
        className="h-16 w-full text-xl font-bold active:scale-[0.98] transition-transform"
        onClick={onContinue}
      >
        {t(`checkin.${pfx}goLogSymptoms`, "Now let's log your symptoms")}
      </Button>
    </div>
  );
};
