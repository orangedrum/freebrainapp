import { useTranslation } from "react-i18next";

export type BrainAvatarState = "awake" | "sleeping";

interface BrainAvatarProps {
  /** Awake = open eyes + smile; sleeping = closed eyes + Zzz. */
  state: BrainAvatarState;
  /** Accessory ids (e.g. "glasses-round", "bowtie") — placeholder markers until the designer's SVG layers land in Phase 2. */
  accessories?: string[];
  /** Rendered width/height in px (square canvas). */
  size?: number;
  className?: string;
}

/**
 * BrainAvatar — cartoon brain avatar (placeholder scaffold, Phase 1).
 *
 * The designer's 14 SVG assets (spec: docs/PRO_FEATURES.md §12) replace the
 * placeholder paths in Phase 2; this API is final:
 *   <BrainAvatar state="awake" accessories={["glasses-round"]} size={64} />
 *
 * Rules: HSL tokens only — no hex, no `text-white` (AGENTS.md §3).
 * Floating is CSS keyframes (.fb-float in index.css) — zero JS animation cost.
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
        {/* Placeholder body — replaced by designer's brain-base.svg (Phase 2) */}
        <ellipse cx="64" cy="62" rx="46" ry="40" className="fill-brand-pink" />
        <path
          d="M64 24 v76"
          className="stroke-brand-accent"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.6"
        />
        <path
          d="M30 48 q10 8 4 18"
          className="stroke-brand-accent"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.45"
        />
        <path
          d="M98 48 q-10 8 -4 18"
          className="stroke-brand-accent"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.45"
        />

        {/* Eyes — the awake/sleeping state swap */}
        {isAwake ? (
          <>
            <circle cx="48" cy="58" r="5" className="fill-foreground" />
            <circle cx="80" cy="58" r="5" className="fill-foreground" />
          </>
        ) : (
          <>
            <path
              d="M42 58 q6 6 12 0"
              className="stroke-foreground"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M74 58 q6 6 12 0"
              className="stroke-foreground"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Mouth */}
        {isAwake ? (
          <path
            d="M54 74 q10 8 20 0"
            className="stroke-foreground"
            strokeWidth="3"
            strokeLinecap="round"
          />
        ) : (
          <ellipse cx="64" cy="76" rx="5" ry="4" className="fill-foreground" opacity="0.7" />
        )}

        {/* Zzz — sleeping only (float comes from .fb-float, not per-letter animation) */}
        {!isAwake && (
          <g className="fill-brand-accent" opacity="0.85">
            <text x="98" y="30" fontSize="14" fontWeight="bold">Z</text>
            <text x="107" y="19" fontSize="10" fontWeight="bold">Z</text>
            <text x="114" y="11" fontSize="7" fontWeight="bold">Z</text>
          </g>
        )}

        {/* Accessory placeholders — one marker per accessory around the crown;
            replaced by the designer's composable <g> layers in Phase 2. */}
        {accessories.map((accessory, index) => {
          const angle = ((-140 + index * 35) * Math.PI) / 180;
          return (
            <circle
              key={accessory}
              cx={64 + Math.cos(angle) * 52}
              cy={62 + Math.sin(angle) * 46}
              r="5"
              className="fill-brand"
              opacity="0.75"
            />
          );
        })}
      </svg>
    </div>
  );
}
