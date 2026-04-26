import type { PlayerVerticalMotion } from "../types.js";

export interface PlatformerMovementConfig {
  minX: number;
  maxX: number;
  horizontalAccelerationPerSecond: number;
  horizontalFrictionPerSecond: number;
  horizontalMaxSpeed: number;
  gravityUpPerSecond: number;
  gravityDownPerSecond: number;
  shortHopGravityMultiplier: number;
  terminalFallVelocity: number;
  jumpVelocity: number;
  jumpBufferMs: number;
  coyoteTimeMs: number;
  landingEpsilon: number;
}

export interface PlatformerMovementState {
  x: number;
  height: number;
  velocity: number;
  horizontalVelocity: number;
  horizontalIntent: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  connected: boolean;
  grounded: boolean;
  lastGroundedAtMs: number | null;
  lastJumpPressedAtMs: number | null;
  lastLandingAtMs: number | null;
  lastPlatformId: string | null;
}

export interface PlatformerCollisionPlatform {
  id: string;
  height: number;
  centerX: number;
  halfWidth: number;
}

export interface PlatformerMovementInput {
  config: PlatformerMovementConfig;
  deltaMs: number;
  nowMs: number;
  platforms: PlatformerCollisionPlatform[];
  state: PlatformerMovementState;
}

export interface PlatformerMovementResult extends PlatformerMovementState {
  verticalMotion: PlayerVerticalMotion;
  didJump: boolean;
  didLand: boolean;
}

export const DEFAULT_PLATFORMER_MOVEMENT_CONFIG: PlatformerMovementConfig = {
  minX: 0.04,
  maxX: 0.96,
  horizontalAccelerationPerSecond: 4.6,
  horizontalFrictionPerSecond: 7.4,
  horizontalMaxSpeed: 0.92,
  gravityUpPerSecond: 9.4,
  gravityDownPerSecond: 13.2,
  shortHopGravityMultiplier: 1.85,
  terminalFallVelocity: -7.25,
  jumpVelocity: 4.85,
  jumpBufferMs: 100,
  coyoteTimeMs: 80,
  landingEpsilon: 0.04,
};

export function stepPlatformerMovement(input: PlatformerMovementInput): PlatformerMovementResult {
  const deltaSeconds = input.deltaMs / 1000;
  const config = input.config;
  const connected = input.state.connected;
  const horizontalIntent = connected ? clamp(input.state.horizontalIntent, -1, 1) : 0;
  const jumpPressed = connected && input.state.jumpPressed;
  const jumpHeld = connected && input.state.jumpHeld;

  let lastJumpPressedAtMs = input.state.lastJumpPressedAtMs;
  if (lastJumpPressedAtMs !== null && input.nowMs - lastJumpPressedAtMs > config.jumpBufferMs) {
    lastJumpPressedAtMs = null;
  }
  if (jumpPressed) {
    lastJumpPressedAtMs = input.nowMs;
  }

  let horizontalVelocity = input.state.horizontalVelocity;
  if (Math.abs(horizontalIntent) > Number.EPSILON) {
    horizontalVelocity += horizontalIntent * config.horizontalAccelerationPerSecond * deltaSeconds;
  } else {
    horizontalVelocity = moveTowardZero(
      horizontalVelocity,
      config.horizontalFrictionPerSecond * deltaSeconds,
    );
  }

  horizontalVelocity = clamp(horizontalVelocity, -config.horizontalMaxSpeed, config.horizontalMaxSpeed);
  let x = clamp(input.state.x + horizontalVelocity * deltaSeconds, config.minX, config.maxX);
  if (x === config.minX || x === config.maxX) {
    horizontalVelocity = 0;
  }

  let height = input.state.height;
  let velocity = input.state.velocity;
  let grounded = false;
  let didJump = false;
  let didLand = false;
  let lastGroundedAtMs = input.state.lastGroundedAtMs;
  let lastLandingAtMs = input.state.lastLandingAtMs;
  let lastPlatformId = input.state.lastPlatformId;

  const standingPlatform = input.state.grounded
    ? findStandingPlatform({
        platforms: input.platforms,
        height,
        x,
        epsilon: config.landingEpsilon,
      })
    : null;

  if (standingPlatform) {
    height = standingPlatform.height;
    velocity = 0;
    grounded = true;
    lastGroundedAtMs = input.nowMs;
    lastPlatformId = standingPlatform.id;
  }

  const bufferedJump =
    lastJumpPressedAtMs !== null && input.nowMs - lastJumpPressedAtMs <= config.jumpBufferMs;
  const coyoteJump =
    lastGroundedAtMs !== null && input.nowMs - lastGroundedAtMs <= config.coyoteTimeMs;

  if (bufferedJump && (grounded || coyoteJump)) {
    velocity = config.jumpVelocity;
    grounded = false;
    didJump = true;
    lastGroundedAtMs = null;
    lastJumpPressedAtMs = null;
  }

  if (didJump) {
    return {
      x,
      height,
      velocity,
      horizontalVelocity,
      horizontalIntent,
      jumpPressed: false,
      jumpHeld,
      connected,
      grounded: false,
      verticalMotion: "jumping",
      lastGroundedAtMs,
      lastJumpPressedAtMs,
      lastLandingAtMs,
      lastPlatformId,
      didJump: true,
      didLand: false,
    };
  }

  if (!didJump && grounded) {
    return {
      x,
      height,
      velocity: 0,
      horizontalVelocity,
      horizontalIntent,
      jumpPressed: false,
      jumpHeld,
      connected,
      grounded: true,
      verticalMotion: "grounded",
      lastGroundedAtMs,
      lastJumpPressedAtMs,
      lastLandingAtMs,
      lastPlatformId,
      didJump: false,
      didLand: false,
    };
  }

  const previousHeight = height;
  const gravity =
    velocity > 0
      ? config.gravityUpPerSecond * (jumpHeld ? 1 : config.shortHopGravityMultiplier)
      : config.gravityDownPerSecond;
  velocity = Math.max(config.terminalFallVelocity, velocity - gravity * deltaSeconds);
  height += velocity * deltaSeconds;

  const landingPlatform =
    velocity <= 0
      ? findLandingPlatform({
          platforms: input.platforms,
          previousHeight,
          currentHeight: height,
          x,
          epsilon: config.landingEpsilon,
        })
      : null;

  if (landingPlatform) {
    height = landingPlatform.height;
    velocity = 0;
    grounded = true;
    didLand = true;
    lastGroundedAtMs = input.nowMs;
    lastLandingAtMs = input.nowMs;
    lastPlatformId = landingPlatform.id;

    const stillBuffered =
      lastJumpPressedAtMs !== null && input.nowMs - lastJumpPressedAtMs <= config.jumpBufferMs;
    if (stillBuffered) {
      velocity = config.jumpVelocity;
      grounded = false;
      didJump = true;
      lastGroundedAtMs = null;
      lastJumpPressedAtMs = null;
    }
  }

  return {
    x,
    height,
    velocity,
    horizontalVelocity,
    horizontalIntent,
    jumpPressed: false,
    jumpHeld,
    connected,
    grounded,
    verticalMotion: grounded ? "grounded" : velocity > 0 ? "jumping" : "falling",
    lastGroundedAtMs,
    lastJumpPressedAtMs,
    lastLandingAtMs,
    lastPlatformId,
    didJump,
    didLand,
  };
}

function findStandingPlatform(input: {
  platforms: PlatformerCollisionPlatform[];
  height: number;
  x: number;
  epsilon: number;
}): PlatformerCollisionPlatform | null {
  return (
    input.platforms.find(
      (platform) =>
        Math.abs(input.height - platform.height) <= input.epsilon &&
        Math.abs(input.x - platform.centerX) <= platform.halfWidth,
    ) ?? null
  );
}

function findLandingPlatform(input: {
  platforms: PlatformerCollisionPlatform[];
  previousHeight: number;
  currentHeight: number;
  x: number;
  epsilon: number;
}): PlatformerCollisionPlatform | null {
  let landing: PlatformerCollisionPlatform | null = null;
  for (const platform of input.platforms) {
    const crossedTop =
      input.previousHeight >= platform.height &&
      input.currentHeight <= platform.height + input.epsilon;
    const overlaps = Math.abs(input.x - platform.centerX) <= platform.halfWidth;
    if (crossedTop && overlaps && (!landing || platform.height > landing.height)) {
      landing = platform;
    }
  }
  return landing;
}

function moveTowardZero(value: number, step: number): number {
  if (Math.abs(value) <= step) {
    return 0;
  }
  return value > 0 ? value - step : value + step;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
