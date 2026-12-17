import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import {
  BrainBase,
  FaceAwakeEyes,
  FaceAwakeMouth,
  FaceSleepEyes,
  FaceSleepMouth,
  FaceSleepZzz,
  ACCESSORY_LAYERS,
} from "@/components/shared/brainAvatarLayers";

export type BrainAvatarState = "awake" | "sleeping";

interface BrainAvatarProps {
  /** Awake = open eyes + smile; sleeping = closed eyes + o mouth + Zzz. */
  state: BrainAvatarState;
  /** Accessory ids ("glasses-round", "crown", …) — composed as overlay layers. */
  accessories?: string[];
  /** Rendered width/height in px (square canvas). */
  size?: number;
  className?: string;
}

/**
 * BrainAvatar — cartoon brain avatar (plan 2.6: finalized layer composition).
 *
 * Shapes live in `brainAvatarLayers.tsx`, converted 1:1 from the designer
 * contract files in `design/brain-avatar/` (spec: docs/PRO_FEATURES.md §12).
 * The API is final: `<BrainAvatar state="awake" accessories={["glasses-round"]} size={64} />`.
 *
 * Rules: HSL tokens only — no hex, no `text-white` (AGENTS.md §3).
 * Floating is CSS keyframes (.fb-float in index.css) — zero JS animation cost.
 * Unknown accessory ids render nothing (a typo degrades, never crashes).
 */
export function BrainAvatar({
  state,
  accessories = [],
  size = 64,
  className = "",
}: BrainAvatarProps) {
  const { t } = useTranslation();
  const isAwake = state === "awake";

  return (
    <div
      className={`fb-float ${className}`}
      role="img"
      aria-label={
        isAwake
          ? t("brainAvatar.awake", "Awake brain avatar")
          : t("brainAvatar.sleeping", "Sleeping brain avatar")
      }
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 128 128" width={size} height={size} fill="none" aria-hidden="true">
        <BrainBase />

        {/* The awake/sleeping state swap */}
        {isAwake ? (
          <>
            <FaceAwakeEyes />
            <FaceAwakeMouth />
          </>
        ) : (
          <>
            <FaceSleepEyes />
            <FaceSleepMouth />
            <FaceSleepZzz />
          </>
        )}

        {/* Accessory layers — composed in prop order, top of the stack */}
        {accessories.map((id) => {
          const layer = ACCESSORY_LAYERS[id];
          return layer ? <Fragment key={id}>{layer}</Fragment> : null;
        })}
      </svg>
    </div>
  );
}
