import { describe, expect, it } from "vitest";

import {
  PHASER_CHALLENGE_ZONES,
  PHASER_RUN_CONFIG,
  buildInitialRunPlatformSpecs,
  computePlayerSpawnCenterY,
  computeMaxJumpRisePx,
  isFirstPlatformReachable,
  resolveChallengeZoneForHeight,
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

  it("defines authored challenge zones with escalating water pressure", () => {
    expect(PHASER_CHALLENGE_ZONES.map((zone) => zone.id)).toEqual([
      "rooftops",
      "billboards",
      "cranes",
      "stormline",
    ]);

    expect(resolveChallengeZoneForHeight(0).id).toBe("rooftops");
    expect(resolveChallengeZoneForHeight(700).id).toBe("billboards");
    expect(resolveChallengeZoneForHeight(1_650).id).toBe("cranes");
    expect(resolveChallengeZoneForHeight(2_800).id).toBe("stormline");

    expect(resolveChallengeZoneForHeight(0).waterPressureMultiplier).toBeLessThan(
      resolveChallengeZoneForHeight(2_800).waterPressureMultiplier,
    );
  });

  it("generates stable, moving, and cracked platforms across height bands", () => {
    const platforms = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG, 48);

    expect(platforms[0]).toMatchObject({
      kind: "stable",
      zoneId: "rooftops",
      movement: null,
    });
    expect(platforms.slice(1).some((platform) => platform.kind === "moving")).toBe(true);
    expect(platforms.slice(1).some((platform) => platform.kind === "cracked")).toBe(true);
    expect(platforms.some((platform) => platform.zoneId === "billboards")).toBe(true);
    expect(platforms.some((platform) => platform.zoneId === "cranes")).toBe(true);
  });

  it("adds spike hazards only after the opening zone and escalates them in later bands", () => {
    const platforms = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG, 80);
    const openingPlatforms = platforms.filter((platform) => platform.zoneId === "rooftops");
    const spikePlatforms = platforms.filter((platform) => platform.hazard?.kind === "spikes");

    expect(openingPlatforms.every((platform) => platform.hazard === null)).toBe(true);
    expect(spikePlatforms.length).toBeGreaterThanOrEqual(4);
    expect(spikePlatforms.every((platform) => platform.zoneId !== "rooftops")).toBe(true);
    expect(spikePlatforms.some((platform) => platform.zoneId === "billboards")).toBe(true);
    expect(spikePlatforms.some((platform) => platform.zoneId === "cranes")).toBe(true);
    expect(spikePlatforms.some((platform) => platform.zoneId === "stormline")).toBe(true);
    expect(spikePlatforms.every((platform) => Math.abs(platform.hazard?.offsetX ?? 0) > 12)).toBe(true);
    expect(spikePlatforms.every((platform) => (platform.hazard?.width ?? 0) <= platform.width * 0.5)).toBe(true);
  });

  it("narrows platforms and increases spacing in later precision zones", () => {
    const platforms = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG, 60);
    const rooftops = platforms.filter((platform) => platform.zoneId === "rooftops");
    const stormline = platforms.filter((platform) => platform.zoneId === "stormline");

    expect(Math.min(...stormline.map((platform) => platform.width))).toBeLessThan(
      Math.min(...rooftops.map((platform) => platform.width)),
    );

    const gaps = platforms.slice(1).map((platform, index) => platforms[index].centerY - platform.centerY);
    const earlyGaps = gaps.slice(0, 8);
    const lateGaps = gaps.slice(-8);

    expect(Math.max(...lateGaps)).toBeGreaterThan(Math.max(...earlyGaps));
  });
});
