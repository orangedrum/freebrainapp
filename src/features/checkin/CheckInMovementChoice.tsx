import React from "react";
import { Activity, Bed, HeartHandshake } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CheckInPerspective } from "./CheckInFlow";

interface CheckInMovementChoiceProps {
  checkinStep: number;
  setCheckinStep: (step: number) => void;
  setCheckinStatus: (status: "moved" | "rest_day" | "flare_up") => void;
  suggestedVideo: any;
  onSwapVideo: () => void;
  setVideoChoice: (choice: "followed" | "own" | "both") => void;
  perspective?: CheckInPerspective;
}

/**
 * Step 1 — movement choice (plan 3.1 labels): Move / Rest / Support.
 * Labels are display-only: the stored statuses stay moved / rest_day /
 * flare_up (Support = the former "tested my brain" flare-up path), so
 * streaks, stats, and history are unaffected by the rename.
 */
export const CheckInMovementChoice: React.FC<CheckInMovementChoiceProps> = ({
  checkinStep,
  setCheckinStep,
  setCheckinStatus,
  perspective = "self",
}) => {
  const { t } = useTranslation();
  const pfx = perspective === "proxy" ? "proxy." : "";

  if (checkinStep === 1) {
    const cardClass =
      "relative p-6 rounded-xl border-2 transition-all duration-200 flex flex-col items-center text-center gap-3 border-border hover:border-primary/50 hover:bg-muted/50 active:scale-[0.97]";
    return (
      <div className="space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => {
              setCheckinStatus("moved");
              setCheckinStep(1.5);
            }}
            className={cardClass}
          >
            <div className="p-3 rounded-full bg-muted text-muted-foreground">
              <Activity className="h-8 w-8 text-success" />
            </div>
            <div>
              <h4 className="font-bold text-lg">{t(`checkin.${pfx}move`, "Move")}</h4>
              <p className="text-sm text-muted-foreground mt-1">
                {t(`checkin.${pfx}moveDesc`, "A guided movement session.")}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCheckinStatus("rest_day");
              setCheckinStep(3);
            }}
            className={cardClass}
          >
            <div className="p-3 rounded-full bg-muted text-muted-foreground">
              <Bed className="h-8 w-8 text-info" />
            </div>
            <div>
              <h4 className="font-bold text-lg">{t(`checkin.${pfx}rest`, "Rest")}</h4>
              <p className="text-sm text-muted-foreground mt-1">
                {t(`checkin.${pfx}restDesc`, "Listen to your brain and rest.")}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCheckinStatus("flare_up");
              setCheckinStep(3);
            }}
            className={cardClass}
          >
            <div className="p-3 rounded-full bg-muted text-muted-foreground">
              <HeartHandshake className="h-8 w-8 text-warning" />
            </div>
            <div>
              <h4 className="font-bold text-lg">{t(`checkin.${pfx}support`, "Support")}</h4>
              <p className="text-sm text-muted-foreground mt-1">
                {t(`checkin.${pfx}supportDesc`, "Supported your brain today — best effort counts.")}
              </p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  return null;
};
