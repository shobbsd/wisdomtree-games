import { describe, expect, it } from "vitest";

import {
  DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
  stepPlatformerMovement,
  type PlatformerMovementState,
} from "../src/core/platformer-movement";

const config = {
  ...DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
  gravityUpPerSecond: 9,
  gravityDownPerSecond: 13,
  jumpVelocity: 4.8,
  terminalFallVelocity: -7.25,
  jumpBufferMs: 100,
  coyoteTimeMs: 80,
  landingEpsilon: 0.04,
};

describe("platformer movement", () => {
  it("lands without auto-bouncing when no jump is buffered", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 200,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-1", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2.2,
        velocity: -1.5,
        x: 0.5,
        grounded: false,
        lastGroundedAtMs: null,
        lastJumpPressedAtMs: null,
      }),
    });

    expect(result.height).toBe(2);
    expect(result.velocity).toBe(0);
    expect(result.grounded).toBe(true);
    expect(result.verticalMotion).toBe("grounded");
    expect(result.lastPlatformId).toBe("platform-1");
    expect(result.lastLandingAtMs).toBe(1_000);
    expect(result.didJump).toBe(false);
  });

  it("jumps from grounded state on a jump edge", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 500,
      platforms: [platform({ id: "platform-0", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2,
        velocity: 0,
        x: 0.5,
        grounded: true,
        jumpPressed: true,
        jumpHeld: true,
        lastGroundedAtMs: 484,
        lastJumpPressedAtMs: null,
        lastPlatformId: "platform-0",
      }),
    });

    expect(result.velocity).toBeCloseTo(config.jumpVelocity, 6);
    expect(result.grounded).toBe(false);
    expect(result.verticalMotion).toBe("jumping");
    expect(result.lastJumpPressedAtMs).toBe(null);
    expect(result.didJump).toBe(true);
  });

  it("fires a buffered jump when landing inside the buffer window", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 120,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-buffer", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2.18,
        velocity: -1.4,
        x: 0.5,
        grounded: false,
        jumpHeld: true,
        lastGroundedAtMs: null,
        lastJumpPressedAtMs: 940,
      }),
    });

    expect(result.height).toBe(2);
    expect(result.velocity).toBe(config.jumpVelocity);
    expect(result.grounded).toBe(false);
    expect(result.verticalMotion).toBe("jumping");
    expect(result.lastLandingAtMs).toBe(1_000);
    expect(result.lastJumpPressedAtMs).toBe(null);
    expect(result.didJump).toBe(true);
  });

  it("does not auto-jump on landing from an expired jump buffer", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 120,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-expired-buffer", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2.18,
        velocity: -1.4,
        x: 0.5,
        grounded: false,
        jumpHeld: true,
        lastGroundedAtMs: null,
        lastJumpPressedAtMs: 850,
      }),
    });

    expect(result.height).toBe(2);
    expect(result.velocity).toBe(0);
    expect(result.grounded).toBe(true);
    expect(result.didJump).toBe(false);
    expect(result.lastJumpPressedAtMs).toBe(null);
  });

  it("refreshes a later jump press after an expired buffer and uses it on landing", () => {
    const refreshed = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 1_000,
      platforms: [],
      state: player({
        height: 2.18,
        velocity: -0.2,
        x: 0.5,
        grounded: false,
        jumpPressed: true,
        jumpHeld: true,
        lastGroundedAtMs: null,
        lastJumpPressedAtMs: 850,
      }),
    });

    expect(refreshed.didJump).toBe(false);
    expect(refreshed.lastJumpPressedAtMs).toBe(1_000);

    const landed = stepPlatformerMovement({
      config,
      deltaMs: 120,
      nowMs: 1_050,
      platforms: [platform({ id: "platform-refreshed-buffer", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: {
        ...refreshed,
        jumpPressed: false,
        jumpHeld: true,
      },
    });

    expect(landed.height).toBe(2);
    expect(landed.velocity).toBe(config.jumpVelocity);
    expect(landed.grounded).toBe(false);
    expect(landed.didJump).toBe(true);
    expect(landed.lastJumpPressedAtMs).toBe(null);
  });

  it("allows coyote jump shortly after walking off a platform", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 1_050,
      platforms: [],
      state: player({
        height: 2,
        velocity: 0,
        x: 0.86,
        grounded: false,
        jumpPressed: true,
        jumpHeld: true,
        lastGroundedAtMs: 1_000,
        lastJumpPressedAtMs: null,
        lastPlatformId: "platform-old",
      }),
    });

    expect(result.velocity).toBeGreaterThan(4);
    expect(result.grounded).toBe(false);
    expect(result.verticalMotion).toBe("jumping");
    expect(result.didJump).toBe(true);
  });

  it("does not coyote jump after the coyote window expires", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 1_100,
      platforms: [],
      state: player({
        height: 2,
        velocity: 0,
        x: 0.86,
        grounded: false,
        jumpPressed: true,
        jumpHeld: true,
        lastGroundedAtMs: 1_000,
        lastJumpPressedAtMs: null,
        lastPlatformId: "platform-old",
      }),
    });

    expect(result.didJump).toBe(false);
    expect(result.velocity).toBeLessThanOrEqual(0);
    expect(result.verticalMotion).toBe("falling");
  });

  it("does not allow a second coyote jump from the same grounded timestamp", () => {
    const firstJump = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 1_050,
      platforms: [],
      state: player({
        height: 2,
        velocity: 0,
        x: 0.86,
        grounded: false,
        jumpPressed: true,
        jumpHeld: true,
        lastGroundedAtMs: 1_000,
        lastJumpPressedAtMs: null,
        lastPlatformId: "platform-old",
      }),
    });

    expect(firstJump.didJump).toBe(true);
    expect(firstJump.lastGroundedAtMs).toBe(null);

    const secondJump = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 1_060,
      platforms: [],
      state: {
        ...firstJump,
        jumpPressed: true,
        jumpHeld: true,
      },
    });

    expect(secondJump.didJump).toBe(false);
    expect(secondJump.velocity).toBeLessThan(config.jumpVelocity);
  });

  it("clamps falling speed at terminal velocity", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 1_000,
      nowMs: 2_000,
      platforms: [],
      state: player({
        height: 10,
        velocity: -6.8,
        grounded: false,
        lastGroundedAtMs: null,
      }),
    });

    expect(result.velocity).toBe(config.terminalFallVelocity);
    expect(result.verticalMotion).toBe("falling");
  });

  it("does not snap onto platforms from below or from the side", () => {
    const fromBelow = stepPlatformerMovement({
      config,
      deltaMs: 100,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-above", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 1.8,
        velocity: 2,
        x: 0.5,
        grounded: false,
        lastGroundedAtMs: null,
      }),
    });
    const fromSide = stepPlatformerMovement({
      config,
      deltaMs: 200,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-side", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2.2,
        velocity: -1.5,
        x: 0.84,
        grounded: false,
        lastGroundedAtMs: null,
      }),
    });

    expect(fromBelow.grounded).toBe(false);
    expect(fromBelow.lastPlatformId).toBe(null);
    expect(fromSide.grounded).toBe(false);
    expect(fromSide.lastPlatformId).toBe(null);
  });

  it("does not snap onto a platform when falling from just below its top", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 100,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-above", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 1.99,
        velocity: -1,
        x: 0.5,
        grounded: false,
        lastGroundedAtMs: null,
      }),
    });

    expect(result.grounded).toBe(false);
    expect(result.didLand).toBe(false);
    expect(result.lastPlatformId).toBe(null);
  });
});

function player(overrides: Partial<PlatformerMovementState> = {}): PlatformerMovementState {
  return {
    x: 0.5,
    height: 4,
    velocity: 0,
    horizontalVelocity: 0,
    horizontalIntent: 0,
    jumpPressed: false,
    jumpHeld: false,
    connected: true,
    grounded: false,
    lastGroundedAtMs: null,
    lastJumpPressedAtMs: null,
    lastLandingAtMs: null,
    lastPlatformId: null,
    ...overrides,
  };
}

function platform(overrides: {
  id: string;
  height: number;
  centerX: number;
  halfWidth: number;
}) {
  return overrides;
}
