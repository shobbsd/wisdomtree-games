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

export type ChallengeZoneId = "rooftops" | "billboards" | "cranes" | "stormline";

export type ChallengePlatformKind = "stable" | "moving" | "cracked" | "spring";

export interface ChallengePlatformMovement {
  axis: "x";
  amplitudePx: number;
  periodMs: number;
  phase: number;
}

export interface ChallengePlatformHazard {
  kind: "spikes";
  offsetX: number;
  width: number;
  height: number;
}

export interface ChallengeZoneSpec {
  id: ChallengeZoneId;
  label: string;
  startsAtHeightPx: number;
  platformWidthPx: number;
  platformGapMinPx: number;
  platformGapMaxPx: number;
  waterPressureMultiplier: number;
  movingPlatformEvery: number | null;
  crackedPlatformEvery: number | null;
  spikePlatformEvery: number | null;
}

export interface RunPlatformSpec {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  kind: ChallengePlatformKind;
  zoneId: ChallengeZoneId;
  movement: ChallengePlatformMovement | null;
  hazard: ChallengePlatformHazard | null;
}

export const PHASER_CHALLENGE_ZONES: ChallengeZoneSpec[] = [
  {
    id: "rooftops",
    label: "Rooftops",
    startsAtHeightPx: 0,
    platformWidthPx: 150,
    platformGapMinPx: 150,
    platformGapMaxPx: 218,
    waterPressureMultiplier: 1,
    movingPlatformEvery: null,
    crackedPlatformEvery: null,
    spikePlatformEvery: null,
  },
  {
    id: "billboards",
    label: "Billboards",
    startsAtHeightPx: 620,
    platformWidthPx: 132,
    platformGapMinPx: 174,
    platformGapMaxPx: 238,
    waterPressureMultiplier: 1.25,
    movingPlatformEvery: 5,
    crackedPlatformEvery: 7,
    spikePlatformEvery: 5,
  },
  {
    id: "cranes",
    label: "Cranes",
    startsAtHeightPx: 1_420,
    platformWidthPx: 116,
    platformGapMinPx: 194,
    platformGapMaxPx: 258,
    waterPressureMultiplier: 1.55,
    movingPlatformEvery: 4,
    crackedPlatformEvery: 6,
    spikePlatformEvery: 5,
  },
  {
    id: "stormline",
    label: "Stormline",
    startsAtHeightPx: 2_500,
    platformWidthPx: 96,
    platformGapMinPx: 212,
    platformGapMaxPx: 276,
    waterPressureMultiplier: 1.9,
    movingPlatformEvery: 3,
    crackedPlatformEvery: 5,
    spikePlatformEvery: 4,
  },
];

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

export function resolveChallengeZoneForHeight(heightPx: number): ChallengeZoneSpec {
  const normalizedHeight = Math.max(0, Math.floor(heightPx));
  return [...PHASER_CHALLENGE_ZONES]
    .reverse()
    .find((zone) => normalizedHeight >= zone.startsAtHeightPx) ?? PHASER_CHALLENGE_ZONES[0];
}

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
    const heightPx = Math.max(0, startY - y);
    const zone = resolveChallengeZoneForHeight(heightPx);
    const centerX =
      index === 0
        ? config.worldWidthPx / 2
        : index === 1
          ? config.worldWidthPx / 2 - 110
          : clampPlatformCenterX(140 + ((index * 173) % 440), zone.platformWidthPx, config.worldWidthPx);
    const kind = resolvePlatformKind(index, zone);
    const platform: RunPlatformSpec = {
      centerX,
      centerY: y,
      width: index === 0 ? config.platformWidthPx : zone.platformWidthPx,
      height: config.platformHeightPx,
      kind,
      zoneId: zone.id,
      movement: kind === "moving" ? buildPlatformMovement(index, zone) : null,
      hazard: buildPlatformHazard(index, zone),
    };
    y -=
      index === 0
        ? config.firstPlatformGapPx
        : zone.platformGapMinPx + ((index * 37) % (zone.platformGapMaxPx - zone.platformGapMinPx + 1));
    return platform;
  });
}

function buildPlatformHazard(index: number, zone: ChallengeZoneSpec): ChallengePlatformHazard | null {
  if (index === 0 || zone.spikePlatformEvery === null || index % zone.spikePlatformEvery !== 0) {
    return null;
  }

  const side = index % 2 === 0 ? -1 : 1;
  const width = Math.min(38, Math.max(28, zone.platformWidthPx * 0.32));
  return {
    kind: "spikes",
    offsetX: side * Math.max(22, zone.platformWidthPx * 0.26),
    width,
    height: 22,
  };
}

function resolvePlatformKind(index: number, zone: ChallengeZoneSpec): ChallengePlatformKind {
  if (index === 0) {
    return "stable";
  }

  if (zone.crackedPlatformEvery !== null && index % zone.crackedPlatformEvery === 0) {
    return "cracked";
  }

  if (zone.movingPlatformEvery !== null && index % zone.movingPlatformEvery === 0) {
    return "moving";
  }

  return "stable";
}

function buildPlatformMovement(index: number, zone: ChallengeZoneSpec): ChallengePlatformMovement {
  const zoneIndex = PHASER_CHALLENGE_ZONES.findIndex((candidate) => candidate.id === zone.id);
  return {
    axis: "x",
    amplitudePx: 34 + zoneIndex * 10,
    periodMs: Math.max(1_700, 3_200 - zoneIndex * 360),
    phase: (index % 8) * 0.55,
  };
}

function clampPlatformCenterX(centerX: number, width: number, worldWidth: number): number {
  const halfWidth = width / 2;
  return Math.max(halfWidth + 18, Math.min(worldWidth - halfWidth - 18, centerX));
}

export function computePlayerSpawnCenterY(
  config: Pick<PhaserRunConfig, "playerHeightPx">,
  platform: Pick<RunPlatformSpec, "centerY" | "height">,
): number {
  return platform.centerY - platform.height / 2 - config.playerHeightPx / 2;
}
