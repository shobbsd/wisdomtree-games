export interface PhaserRunConfig {
  worldWidthPx: number;
  worldHeightPx: number;
  arcadeFps: number;
  gravityY: number;
  jumpVelocityY: number;
  horizontalAccelerationX: number;
  horizontalDragX: number;
  maxVelocityX: number;
  maxFallVelocityY: number;
  playerWidthPx: number;
  playerHeightPx: number;
  platformWidthPx: number;
  platformHeightPx: number;
  firstPlatformGapPx: number;
  firstPlatformReachMarginPx: number;
  platformGapMinPx: number;
  platformGapMaxPx: number;
  coyoteTimeMs: number;
  jumpBufferMs: number;
  scoreReportCadenceMs: number;
  lobbyPollCadenceMs: number;
  autoBounce: false;
}

export interface RunPlatformSpec {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

export const PHASER_RUN_CONFIG: PhaserRunConfig = {
  worldWidthPx: 720,
  worldHeightPx: 720,
  arcadeFps: 60,
  gravityY: 1750,
  jumpVelocityY: -940,
  horizontalAccelerationX: 2600,
  horizontalDragX: 2200,
  maxVelocityX: 330,
  maxFallVelocityY: 980,
  playerWidthPx: 34,
  playerHeightPx: 46,
  platformWidthPx: 150,
  platformHeightPx: 18,
  firstPlatformGapPx: 130,
  firstPlatformReachMarginPx: 36,
  platformGapMinPx: 170,
  platformGapMaxPx: 240,
  coyoteTimeMs: 90,
  jumpBufferMs: 110,
  scoreReportCadenceMs: 250,
  lobbyPollCadenceMs: 500,
  autoBounce: false,
};

export function computeMaxJumpRisePx(config: Pick<PhaserRunConfig, "jumpVelocityY" | "gravityY">): number {
  return (config.jumpVelocityY * config.jumpVelocityY) / (2 * config.gravityY);
}

export function isFirstPlatformReachable(
  config: Pick<
    PhaserRunConfig,
    "jumpVelocityY" | "gravityY" | "firstPlatformGapPx" | "firstPlatformReachMarginPx"
  >,
): boolean {
  return computeMaxJumpRisePx(config) >= config.firstPlatformGapPx + config.firstPlatformReachMarginPx;
}

export function buildInitialRunPlatformSpecs(config: PhaserRunConfig, count = 80): RunPlatformSpec[] {
  const startY = 660;
  let y = startY;

  return Array.from({ length: count }, (_, index) => {
    const centerX =
      index === 0
        ? config.worldWidthPx / 2
        : index === 1
          ? config.worldWidthPx / 2 - 110
          : 140 + ((index * 173) % 440);
    const platform: RunPlatformSpec = {
      centerX,
      centerY: y,
      width: config.platformWidthPx,
      height: config.platformHeightPx,
    };
    y -=
      index === 0
        ? config.firstPlatformGapPx
        : config.platformGapMinPx + ((index * 37) % (config.platformGapMaxPx - config.platformGapMinPx + 1));
    return platform;
  });
}

export function computePlayerSpawnCenterY(
  config: Pick<PhaserRunConfig, "playerHeightPx">,
  platform: Pick<RunPlatformSpec, "centerY" | "height">,
): number {
  return platform.centerY - platform.height / 2 - config.playerHeightPx / 2;
}
