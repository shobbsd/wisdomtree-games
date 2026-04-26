import type { PlatformKind, PlatformSnapshot } from "../types.js";

const CENTER_PATTERN = [0.28, 0.52, 0.74, 0.4, 0.62, 0.22, 0.82] as const;
const WIDTH_MULTIPLIERS = [1.15, 0.95, 0.82, 1, 0.78, 0.9, 0.72] as const;
const PLATFORM_SKINS = [
  { kind: "rooftop", variant: "brick-parapet" },
  { kind: "scaffold", variant: "steel-crossbeam" },
  { kind: "ledge", variant: "concrete-lip" },
  { kind: "vent", variant: "service-vent" },
  { kind: "plank", variant: "timber-plank" },
] as const satisfies ReadonlyArray<{ kind: PlatformKind; variant: string }>;

export interface PlatformGenerationConfig {
  startHeight: number;
  spacing: number;
  baseHalfWidth: number;
}

export interface BuildPlatformSnapshotInput extends PlatformGenerationConfig {
  index: number;
}

export interface BuildVisiblePlatformSnapshotsInput extends PlatformGenerationConfig {
  groundHeight: number;
  maxPlayerHeight: number;
  viewPadding: number;
}

export interface PlatformIndexForHeightInput extends PlatformGenerationConfig {
  height: number;
}

export function buildPlatformSnapshot(input: BuildPlatformSnapshotInput): PlatformSnapshot {
  const centerX = CENTER_PATTERN[positiveModulo(input.index, CENTER_PATTERN.length)];
  const widthMultiplier = WIDTH_MULTIPLIERS[positiveModulo(input.index, WIDTH_MULTIPLIERS.length)];
  const skin = PLATFORM_SKINS[positiveModulo(input.index, PLATFORM_SKINS.length)];

  return {
    id: `platform-${input.index}`,
    height: roundToFourDecimals(input.startHeight + input.index * input.spacing),
    centerX,
    halfWidth: roundToFourDecimals(clamp(input.baseHalfWidth * widthMultiplier, 0.12, 0.22)),
    kind: skin.kind,
    variant: skin.variant,
  };
}

export function buildVisiblePlatformSnapshots(
  input: BuildVisiblePlatformSnapshotsInput,
): PlatformSnapshot[] {
  const lowerHeight = Math.max(0, input.groundHeight - input.viewPadding);
  const upperHeight = Math.max(input.maxPlayerHeight + 4, input.groundHeight + 8);
  const firstIndex = Math.max(0, platformIndexForHeight({ ...input, height: lowerHeight }) - 1);
  const lastIndex = platformIndexForHeight({ ...input, height: upperHeight }) + 1;
  const platforms: PlatformSnapshot[] = [];

  for (let index = firstIndex; index <= lastIndex; index += 1) {
    platforms.push(buildPlatformSnapshot({ ...input, index }));
  }

  return platforms;
}

export function platformIndexForHeight(input: PlatformIndexForHeightInput): number {
  return Math.max(0, Math.floor((input.height - input.startHeight) / input.spacing));
}

function roundToFourDecimals(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
