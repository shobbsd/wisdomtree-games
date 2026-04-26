import { describe, expect, it } from "vitest";

import {
  PHASER_RUN_CONFIG,
  computeMaxJumpRisePx,
  isFirstPlatformReachable,
} from "../src/playable/phaser-run-config";

describe("Phaser run physics tuning", () => {
  it("keeps the first platform reachable with margin", () => {
    expect(computeMaxJumpRisePx(PHASER_RUN_CONFIG)).toBeGreaterThanOrEqual(
      PHASER_RUN_CONFIG.firstPlatformGapPx + PHASER_RUN_CONFIG.firstPlatformReachMarginPx,
    );
    expect(isFirstPlatformReachable(PHASER_RUN_CONFIG)).toBe(true);
  });

  it("uses precision platformer tuning instead of auto-bounce tuning", () => {
    expect(PHASER_RUN_CONFIG.autoBounce).toBe(false);
    expect(PHASER_RUN_CONFIG.coyoteTimeMs).toBeGreaterThan(0);
    expect(PHASER_RUN_CONFIG.jumpBufferMs).toBeGreaterThan(0);
    expect(PHASER_RUN_CONFIG.arcadeFps).toBe(60);
  });
});
