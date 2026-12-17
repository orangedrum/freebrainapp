import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { BrainAvatar } from "@/components/shared/BrainAvatar";

/**
 * BrainAvatar layer composition (plan 2.6 test criteria):
 *  - awake/sleeping must be visibly different DOM (open eyes vs closed + Zzz)
 *  - accessories must compose as overlays (glasses + hat together)
 *  - unknown accessory ids degrade to "no layer", never a crash
 * Shapes come from `brainAvatarLayers.tsx` (converted from design/brain-avatar/).
 */
afterEach(cleanup);

describe("BrainAvatar (plan 2.6)", () => {
  it("awake and sleeping render visibly different faces", () => {
    const awake = render(<BrainAvatar state="awake" />);
    const awakeCircles = awake.container.querySelectorAll("circle").length;
    const awakePaths = awake.container.querySelectorAll("path").length;
    cleanup();

    const sleeping = render(<BrainAvatar state="sleeping" />);
    const sleepingCircles = sleeping.container.querySelectorAll("circle").length;
    const sleepingPaths = sleeping.container.querySelectorAll("path").length;

    expect(awakeCircles).toBe(2); // open eyes are circles
    expect(sleepingCircles).toBe(0); // closed eyes are stroke paths; o mouth is an ellipse
    // Zzz + closed-eye curves give sleeping strictly more strokes than awake
    expect(sleepingPaths).toBeGreaterThan(awakePaths);
  });

  it("composes accessories together (glasses + crown)", () => {
    const { container } = render(
      <BrainAvatar state="awake" accessories={["glasses-round", "crown"]} />
    );
    // 2 eye circles + 2 lens circles from the glasses layer
    expect(container.querySelectorAll("circle")).toHaveLength(4);
    // the crown layer paints its own gold shape on top
    expect(container.querySelector('path[fill="hsl(var(--gold))"]')).not.toBeNull();
  });

  it("ignores unknown accessory ids instead of crashing", () => {
    const { container } = render(
      <BrainAvatar state="awake" accessories={["does-not-exist"]} />
    );
    expect(container.querySelectorAll("circle")).toHaveLength(2);
  });

  it("labels the state for screen readers", () => {
    const awake = render(<BrainAvatar state="awake" />);
    expect(awake.container.querySelector('[role="img"]')?.getAttribute("aria-label")).toMatch(
      /awake/i
    );
    cleanup();

    const sleeping = render(<BrainAvatar state="sleeping" />);
    expect(sleeping.container.querySelector('[role="img"]')?.getAttribute("aria-label")).toMatch(
      /sleeping/i
    );
  });
});
