import type { ReactElement } from "react";

/**
 * brainAvatarLayers — the BrainAvatar asset layers as inline JSX (plan 2.6).
 *
 * Source of truth: `design/brain-avatar/*.svg` — one export per file, same
 * order, same 128×128 paste-in-place coordinates (delivery contract:
 * docs/PRO_FEATURES.md §12). When the designer's real art arrives, replace
 * the shapes here file-by-file; the component API never changes.
 *
 * Colors are HSL tokens only (AGENTS.md §3) — these layers render inline in
 * the DOM, so `hsl(var(--…))` resolves against the live app theme.
 */

/** Body silhouette + fold lines — design/brain-avatar/brain-base.svg */
export function BrainBase(): ReactElement {
  return (
    <>
      <ellipse cx="64" cy="62" rx="46" ry="40" fill="hsl(var(--brand-pink))" />
      <path
        d="M64 24 v76"
        stroke="hsl(var(--brand-accent))"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.6"
        fill="none"
      />
      <path
        d="M30 48 q10 8 4 18"
        stroke="hsl(var(--brand-accent))"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.45"
        fill="none"
      />
      <path
        d="M98 48 q-10 8 -4 18"
        stroke="hsl(var(--brand-accent))"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.45"
        fill="none"
      />
    </>
  );
}

/** Open eyes (awake) — face-awake-eyes.svg */
export function FaceAwakeEyes(): ReactElement {
  return (
    <>
      <circle cx="48" cy="58" r="5" fill="hsl(var(--foreground))" />
      <circle cx="80" cy="58" r="5" fill="hsl(var(--foreground))" />
    </>
  );
}

/** Smile (awake) — face-awake-mouth.svg */
export function FaceAwakeMouth(): ReactElement {
  return (
    <path
      d="M54 74 q10 8 20 0"
      stroke="hsl(var(--foreground))"
      strokeWidth="3"
      strokeLinecap="round"
      fill="none"
    />
  );
}

/**
 * Mood mouth (symptom slider face, plan 3.1) — one quadratic arc whose
 * control point travels from a frown (value 0, control −8) through flat
 * (value 5, control 0) to the awake smile (value 10, control +8, matching
 * FaceAwakeMouth exactly at the top). Canvas coords mirror the designer
 * contract (mouth spans x54→74 at y74).
 */
export function FaceMoodMouth({ value }: { value: number }): ReactElement {
  const clamped = Math.max(0, Math.min(10, value));
  const control = -8 + clamped * 1.6;
  return (
    <path
      d={`M54 74 q10 ${control.toFixed(1)} 20 0`}
      stroke="hsl(var(--foreground))"
      strokeWidth="3"
      strokeLinecap="round"
      fill="none"
    />
  );
}

/** Closed-eye curves (sleeping) — face-sleep-eyes.svg */
export function FaceSleepEyes(): ReactElement {
  return (
    <>
      <path
        d="M42 58 q6 6 12 0"
        stroke="hsl(var(--foreground))"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M74 58 q6 6 12 0"
        stroke="hsl(var(--foreground))"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
    </>
  );
}

/** Small o mouth (sleeping) — face-sleep-mouth.svg */
export function FaceSleepMouth(): ReactElement {
  return <ellipse cx="64" cy="76" rx="5" ry="4" fill="hsl(var(--foreground))" opacity="0.7" />;
}

/** Zzz (sleeping) — face-sleep-zzz.svg, stroked paths (never fonts) */
export function FaceSleepZzz(): ReactElement {
  return (
    <g
      stroke="hsl(var(--brand-accent))"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      opacity="0.85"
    >
      <path d="M98 16 h10 l-10 14 h10" />
      <path d="M107 9 h8 l-8 10 h8" strokeWidth="2.5" />
      <path d="M114 4 h6 l-6 7 h6" strokeWidth="2" />
    </g>
  );
}

/**
 * Composable accessory layers keyed by the `accessories` prop value —
 * the filename minus `acc-` (design/brain-avatar/acc-*.svg).
 * Unknown ids are ignored by BrainAvatar, so a typo degrades to "no layer".
 */
export const ACCESSORY_LAYERS: Record<string, ReactElement> = {
  "glasses-round": (
    <g stroke="hsl(var(--foreground))" strokeWidth="3" fill="none">
      <circle cx="48" cy="58" r="13" />
      <circle cx="80" cy="58" r="13" />
      <path d="M61 58 h6" />
    </g>
  ),
  "glasses-square": (
    <g stroke="hsl(var(--foreground))" strokeWidth="3" fill="none">
      <rect x="35" y="47" width="26" height="22" rx="3" />
      <rect x="67" y="47" width="26" height="22" rx="3" />
      <path d="M61 58 h6" />
    </g>
  ),
  cap: (
    <>
      <path d="M26 44 a38 32 0 0 1 76 0 Z" fill="hsl(var(--brand-primary))" />
      <rect x="96" y="39" width="24" height="7" rx="3" fill="hsl(var(--brand-primary))" />
    </>
  ),
  beanie: (
    <>
      <path d="M28 46 a36 30 0 0 1 72 0 z" fill="hsl(var(--gold))" />
      <rect x="26" y="42" width="76" height="9" rx="4" fill="hsl(var(--gold))" />
      <circle cx="64" cy="12" r="6" fill="hsl(var(--brand-pink))" />
    </>
  ),
  bowtie: (
    <>
      <path d="M64 96 L44 86 v20 z" fill="hsl(var(--brand-accent))" />
      <path d="M64 96 L84 86 v20 z" fill="hsl(var(--brand-accent))" />
      <circle cx="64" cy="96" r="5" fill="hsl(var(--brand-primary))" />
    </>
  ),
  headphones: (
    <>
      <path
        d="M24 56 a40 38 0 0 1 80 0"
        fill="none"
        stroke="hsl(var(--brand-primary))"
        strokeWidth="5"
      />
      <rect x="16" y="52" width="14" height="22" rx="6" fill="hsl(var(--brand-primary))" />
      <rect x="98" y="52" width="14" height="22" rx="6" fill="hsl(var(--brand-primary))" />
    </>
  ),
  "party-hat": (
    <>
      <path d="M64 6 L88 46 L40 46 Z" fill="hsl(var(--brand-accent))" />
      <circle cx="64" cy="6" r="5" fill="hsl(var(--gold))" />
    </>
  ),
  crown: <path d="M34 44 L40 22 L52 34 L64 16 L76 34 L88 22 L94 44 Z" fill="hsl(var(--gold))" />,
};
