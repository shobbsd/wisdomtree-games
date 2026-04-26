import { describe, expect, it } from "vitest";

import {
  PHASER_RUN_CONFIG,
  buildInitialRunPlatformSpecs,
  computePlayerSpawnCenterY,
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

  it("starts the player on a centered platform before the first jump", () => {
    const [startPlatform, firstJumpPlatform] = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG);
    const spawnX = PHASER_RUN_CONFIG.worldWidthPx / 2;
    const startHalfWidth = PHASER_RUN_CONFIG.platformWidthPx / 2;

    expect(startPlatform.centerX).toBe(spawnX);
    expect(spawnX).toBeGreaterThanOrEqual(startPlatform.centerX - startHalfWidth);
    expect(spawnX).toBeLessThanOrEqual(startPlatform.centerX + startHalfWidth);
    expect(startPlatform.centerY - firstJumpPlatform.centerY).toBe(PHASER_RUN_CONFIG.firstPlatformGapPx);
  });

  it("spawns the player standing above the start platform without overlap", () => {
    const [startPlatform] = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG);
    const spawnCenterY = computePlayerSpawnCenterY(PHASER_RUN_CONFIG, startPlatform);
    const playerBottomY = spawnCenterY + PHASER_RUN_CONFIG.playerHeightPx / 2;
    const platformTopY = startPlatform.centerY - startPlatform.height / 2;

    expect(playerBottomY).toBe(platformTopY);
  });

  it("offsets the first jump platform away from the spawn column", () => {
    const [, firstJumpPlatform] = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG);
    const spawnX = PHASER_RUN_CONFIG.worldWidthPx / 2;
    const playerHalfWidth = PHASER_RUN_CONFIG.playerWidthPx / 2;
    const platformHalfWidth = firstJumpPlatform.width / 2;
    const firstPlatformRightEdge = firstJumpPlatform.centerX + platformHalfWidth;
    const playerLeftEdge = spawnX - playerHalfWidth;

    expect(firstPlatformRightEdge).toBeLessThanOrEqual(playerLeftEdge - 8);
  });

  it("keeps the opening platform within the first real jump score band", () => {
    const [, firstJumpPlatform] = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG);
    const standCenterY = computePlayerSpawnCenterY(PHASER_RUN_CONFIG, firstJumpPlatform);
    const scoreRequiredToStand = 660 - standCenterY;

    expect(scoreRequiredToStand).toBeLessThanOrEqual(170);
  });
});
