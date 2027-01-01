import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Watch, CheckCircle2 } from "lucide-react";
import { BrainAvatar } from "@/components/shared/BrainAvatar";
import type { CheckinStatus } from "./useCheckInData";

interface CheckInSymptomStepProps {
  userSymptoms: string[];
  symptomLevels: Record<string, number>;
  setSymptomLevels: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  checkinStatus: CheckinStatus;
  deviceTrackedSymptoms?: { name: string; value: number; unit: string }[];
  /** Closes the flow and jumps to Profile → Wellness Parameters. When
   *  absent, the customize note renders as plain text. */
  onCustomizeSymptoms?: () => void;
  onBack: () => void;
  onContinue: () => void;
}

/**
 * Symptoms step (plan 3.1 Frame 5a): ONE symptom per screen, pager-style.
 * The brain above the slider mirrors the value — mouth morphs frown (0)
 * → flat (5) → smile (10) via BrainAvatar's mood prop. Default symptom
 * list is General Wellness only (DEFAULT_WELLNESS_PARAMS in
 * useCheckInData); users who customized in settings see their own list,
 * one screen each. The "track more" note always shows (owner decision).
 */
export const CheckInSymptomStep: React.FC<CheckInSymptomStepProps> = ({
  userSymptoms,
  symptomLevels,
  setSymptomLevels,
  deviceTrackedSymptoms = [],
  onCustomizeSymptoms,
  onBack,
  onContinue,
}) => {
  const { t } = useTranslation();
  const symptoms =
    userSymptoms.length > 0 ? userSymptoms : ["general wellness"];
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);

  const clampedIndex = Math.min(index, symptoms.length - 1);
  const symptom = symptoms[clampedIndex];
  const value = symptomLevels[symptom] ?? 0;
  const isFirst = clampedIndex === 0;
  const isLast = clampedIndex === symptoms.length - 1;

  const goBack = () => {
    if (isFirst) {
      onBack();
      return;
    }
    setDirection(-1);
    setIndex(clampedIndex - 1);
  };

  const goContinue = () => {
    if (isLast) {
      onContinue();
      return;
    }
    setDirection(1);
    setIndex(clampedIndex + 1);
  };

  return (
    <div className="space-y-8">
      {/* Device-tracked symptoms (read-only) — first symptom screen only */}
      {isFirst && deviceTrackedSymptoms.length > 0 && (
        <div className="max-w-2xl mx-auto space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <Watch className="h-3.5 w-3.5 text-primary" />
            {t("checkin.deviceTracked", "Device-Tracked Metrics")}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {deviceTrackedSymptoms.map((metric) => (
              <div
                key={metric.name}
                className="flex items-center justify-between bg-primary/5 border border-primary/20 rounded-xl px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  <span className="text-sm font-medium">{metric.name}</span>
                </div>
                <span className="text-sm font-bold text-primary">
                  {metric.value} {metric.unit}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* One symptom per screen, brain mood mirrors the slider */}
      <div
        key={symptom}
        className={
          "space-y-6 max-w-2xl mx-auto py-4 animate-in fade-in " +
          (direction === 1 ? "slide-in-from-right-4" : "slide-in-from-left-4")
        }
      >
        <p className="text-center text-sm font-medium text-muted-foreground">
          {t("checkin.symptomOf", {
            current: clampedIndex + 1,
            total: symptoms.length,
            defaultValue: "{{current}} of {{total}}",
          })}
        </p>
        <div className="flex flex-col items-center gap-2">
          <BrainAvatar state="awake" mood={value} size={144} />
          <Label className="text-2xl md:text-3xl font-bold capitalize text-center">
            {symptom}
          </Label>
          <div className="text-[clamp(3.5rem,9vw,4.5rem)] font-bold text-primary leading-none">
            {value}
            <span className="text-2xl md:text-3xl text-muted-foreground">/10</span>
          </div>
        </div>
        <div className="py-6 px-2">
          <Slider
            min={0}
            max={10}
            step={1}
            value={[value]}
            onValueChange={(val) =>
              setSymptomLevels((prev) => ({ ...prev, [symptom]: val[0] }))
            }
            className="w-full"
          />
        </div>
        <div className="flex justify-between text-base md:text-lg font-medium text-muted-foreground px-2">
          <span>{t("checkin.mild", "Bad")}</span>
          <span>{t("checkin.severe", "Great")}</span>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          {onCustomizeSymptoms ? (
            <>
              {t("checkin.trackMoreSymptomsPrefix", "Want to track more symptoms? Go to ")}
              <button
                type="button"
                onClick={onCustomizeSymptoms}
                className="font-semibold text-primary underline underline-offset-2 transition-transform active:scale-[0.97]"
              >
                {t("checkin.settingsLink", "settings")}
              </button>
              {t("checkin.trackMoreSymptomsSuffix", " to customize.")}
            </>
          ) : (
            t(
              "checkin.trackMoreSymptoms",
              "Want to track more symptoms? Go to settings to customize."
            )
          )}
        </p>
      </div>

      <div className="sticky bottom-0 bg-background/95 backdrop-blur pt-3 pb-2 flex flex-col sm:flex-row justify-center gap-4">
        <Button variant="ghost" className="h-14" onClick={goBack}>
          {t("checkin.goBack", "Go Back")}
        </Button>
        <Button size="lg" className="h-14 min-w-[200px] text-lg font-bold" onClick={goContinue}>
          {t("checkin.continue", "Continue")}
        </Button>
      </div>
    </div>
  );
};
