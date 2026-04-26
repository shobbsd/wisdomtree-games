import { createHash } from "node:crypto";

import type { PlatformSnapshot, PlayerInput, PlayerSnapshot, PlayerVerticalMotion, SessionSnapshot } from "../types.js";

const WORLD_MIN_X = 0;
const WORLD_MAX_X = 1;
const PLATFORM_VERTICAL_SPACING = 0.9;
const PLATFORM_BASE_HEIGHT = 0.75;
const PLATFORM_HALF_WIDTH = 0.14;
const VISIBLE_PLATFORM_PADDING = 8;
const HORIZONTAL_SPEED_PER_SECOND = 0.8;
const PLATFORM_BOUNCE_VELOCITY = 3.2;

interface MultiplayerSessionOptions {
  sessionId: string;
  groundStartSpeed?: number;
  groundAccelerationPerSecond?: number;
  groundMaxSpeed?: number;
  reconnectGraceMs?: number;
  gravityPerSecond?: number;
  thrustForcePerSecond?: number;
}

interface JoinPlayerOptions {
  spawnHeight?: number;
  spawnX?: number;
  nowMs: number;
}

interface PlayerState {
  playerId: string;
  x: number;
  height: number;
  velocity: number;
  horizontalVelocity: number;
  horizontalIntent: number;
  jumpPressed: boolean;
  platformingEnabled: boolean;
  thrust: number;
  connected: boolean;
  isEliminated: boolean;
  grounded: boolean;
  verticalMotion: PlayerVerticalMotion;
  lastPlatformId: string | null;
  lastBounceAtMs: number | null;
  eliminationReason: "ground" | "disconnected" | null;
  lastInputSequence: number;
  survivalMs: number;
  disconnectExpiresAtMs: number | null;
  disconnectExpiresAtSessionMs: number | null;
  resumeToken: string | null;
}

interface DisconnectResult {
  playerId: string;
  resumeToken: string;
  expiresAtMs: number;
}

interface ReconnectResult {
  connected: boolean;
  playerId?: string;
  reason?: "unknown_token" | "token_expired";
}

type SubmitInputResult =
  | { accepted: true }
  | {
      accepted: false;
      reason:
        | "stale"
        | "out_of_order"
        | "missing_player"
        | "disconnected"
        | "eliminated"
        | "invalid_horizontal"
        | "invalid_jump_pressed";
    };

export class MultiplayerSession {
  readonly sessionId: string;

  private readonly reconnectGraceMs: number;

  private readonly groundAccelerationPerSecond: number;

  private readonly groundMaxSpeed: number;

  private readonly gravityPerSecond: number;

  private readonly thrustForcePerSecond: number;

  private readonly players = new Map<string, PlayerState>();

  private tokenCounter = 0;

  private tickCount = 0;

  private elapsedMs = 0;

  private groundHeight = 0;

  private groundRiseSpeed: number;

  constructor(options: MultiplayerSessionOptions) {
    this.sessionId = options.sessionId;
    this.reconnectGraceMs = options.reconnectGraceMs ?? 30_000;
    this.groundRiseSpeed = options.groundStartSpeed ?? 0.5;
    this.groundAccelerationPerSecond = options.groundAccelerationPerSecond ?? 0.12;
    this.groundMaxSpeed = options.groundMaxSpeed ?? 4.5;
    this.gravityPerSecond = options.gravityPerSecond ?? 1.5;
    this.thrustForcePerSecond = options.thrustForcePerSecond ?? 3;
  }

  joinPlayer(playerId: string, options: JoinPlayerOptions): PlayerSnapshot {
    if (this.players.has(playerId)) {
      throw new Error(`Player ${playerId} already joined`);
    }

    const state: PlayerState = {
      playerId,
      x: clamp(options.spawnX ?? 0.5, WORLD_MIN_X, WORLD_MAX_X),
      height: options.spawnHeight ?? 5,
      velocity: 0,
      horizontalVelocity: 0,
      horizontalIntent: 0,
      jumpPressed: false,
      platformingEnabled: false,
      thrust: 0,
      connected: true,
      isEliminated: false,
      grounded: false,
      verticalMotion: "falling",
      lastPlatformId: null,
      lastBounceAtMs: null,
      eliminationReason: null,
      lastInputSequence: 0,
      survivalMs: 0,
      disconnectExpiresAtMs: null,
      disconnectExpiresAtSessionMs: null,
      resumeToken: null,
    };

    this.players.set(playerId, state);

    return this.toPlayerSnapshot(state);
  }

  disconnectPlayer(playerId: string, nowMs: number): DisconnectResult {
    const player = this.requirePlayer(playerId);

    const resumeToken = `${this.sessionId}:${playerId}:${++this.tokenCounter}`;
    const expiresAtMs = nowMs + this.reconnectGraceMs;

    player.connected = false;
    player.disconnectExpiresAtMs = expiresAtMs;
    player.disconnectExpiresAtSessionMs = this.elapsedMs + this.reconnectGraceMs;
    player.resumeToken = resumeToken;

    return {
      playerId,
      resumeToken,
      expiresAtMs,
    };
  }

  reconnectPlayer(resumeToken: string, nowMs: number): ReconnectResult {
    for (const player of this.players.values()) {
      if (player.resumeToken !== resumeToken) {
        continue;
      }

      if (player.disconnectExpiresAtMs !== null && nowMs > player.disconnectExpiresAtMs) {
        player.isEliminated = true;
        player.connected = false;
        player.eliminationReason = "disconnected";
        player.resumeToken = null;
        player.disconnectExpiresAtMs = null;
        player.disconnectExpiresAtSessionMs = null;

        return {
          connected: false,
          reason: "token_expired",
          playerId: player.playerId,
        };
      }

      player.connected = true;
      player.resumeToken = null;
      player.disconnectExpiresAtMs = null;
      player.disconnectExpiresAtSessionMs = null;

      return {
        connected: true,
        playerId: player.playerId,
      };
    }

    return {
      connected: false,
      reason: "unknown_token",
    };
  }

  submitInput(playerId: string, input: PlayerInput): SubmitInputResult {
    const player = this.players.get(playerId);

    if (!player) {
      return { accepted: false, reason: "missing_player" };
    }

    if (!player.connected) {
      return { accepted: false, reason: "disconnected" };
    }

    if (player.isEliminated) {
      return { accepted: false, reason: "eliminated" };
    }

    if (input.sequence <= player.lastInputSequence) {
      return { accepted: false, reason: "stale" };
    }

    if (input.sequence !== player.lastInputSequence + 1) {
      return { accepted: false, reason: "out_of_order" };
    }

    if (input.horizontal !== undefined && (!Number.isFinite(input.horizontal) || input.horizontal < -1 || input.horizontal > 1)) {
      return { accepted: false, reason: "invalid_horizontal" };
    }

    if (input.jumpPressed !== undefined && typeof input.jumpPressed !== "boolean") {
      return { accepted: false, reason: "invalid_jump_pressed" };
    }

    player.lastInputSequence = input.sequence;
    player.thrust = clamp(input.thrust, -1, 1);

    if (input.horizontal !== undefined || input.jumpPressed !== undefined) {
      player.platformingEnabled = true;
    }

    if (input.horizontal !== undefined) {
      player.horizontalIntent = input.horizontal;
    }

    if (input.jumpPressed !== undefined) {
      player.jumpPressed = input.jumpPressed;
    }

    return { accepted: true };
  }

  tick(deltaMs: number): SessionSnapshot {
    if (deltaMs <= 0) {
      return this.getSnapshot();
    }

    const deltaSeconds = deltaMs / 1000;

    this.tickCount += 1;
    this.elapsedMs += deltaMs;
    this.groundRiseSpeed = Math.min(
      this.groundMaxSpeed,
      this.groundRiseSpeed + this.groundAccelerationPerSecond * deltaSeconds,
    );
    this.groundHeight += this.groundRiseSpeed * deltaSeconds;

    for (const player of this.players.values()) {
      if (player.isEliminated) {
        continue;
      }

      if (player.disconnectExpiresAtSessionMs !== null && this.elapsedMs > player.disconnectExpiresAtSessionMs) {
        player.isEliminated = true;
        player.connected = false;
        player.eliminationReason = "disconnected";
        player.disconnectExpiresAtMs = null;
        player.disconnectExpiresAtSessionMs = null;
        player.resumeToken = null;
        continue;
      }

      const previousHeight = player.height;

      if (player.platformingEnabled) {
        player.horizontalVelocity = player.connected ? player.horizontalIntent * HORIZONTAL_SPEED_PER_SECOND : 0;
        player.x = wrapUnit(player.x + player.horizontalVelocity * deltaSeconds);
        player.velocity -= this.gravityPerSecond * deltaSeconds;
        player.height += player.velocity * deltaSeconds;

        this.applyPlatformBounce(player, previousHeight);
      } else {
        const thrustAcceleration = player.connected ? player.thrust * this.thrustForcePerSecond : 0;
        const acceleration = thrustAcceleration - this.gravityPerSecond;

        player.velocity += acceleration * deltaSeconds;
        player.height += player.velocity * deltaSeconds;
      }

      player.grounded = false;
      player.verticalMotion = player.velocity > 0 ? "jumping" : "falling";

      player.survivalMs += deltaMs;

      if (player.height <= this.groundHeight) {
        player.height = this.groundHeight;
        player.velocity = 0;
        player.isEliminated = true;
        player.connected = false;
        player.grounded = true;
        player.verticalMotion = "grounded";
        player.eliminationReason = "ground";
      }
    }

    return this.getSnapshot();
  }

  getSnapshot(): SessionSnapshot {
    const platforms = this.getVisiblePlatforms();
    const playerStates = [...this.players.values()].sort((a, b) => a.playerId.localeCompare(b.playerId));
    const players = playerStates.map((player) => this.toPlayerSnapshot(player));

    const stateHash = createHash("sha256")
      .update(
        JSON.stringify({
          tick: this.tickCount,
          groundHeight: round(this.groundHeight),
          groundRiseSpeed: round(this.groundRiseSpeed),
          platforms,
          players: playerStates.map((player) => ({
            playerId: player.playerId,
            x: round(player.x),
            height: round(player.height),
            velocity: round(player.velocity),
            horizontalVelocity: round(player.horizontalVelocity),
            horizontalIntent: round(player.horizontalIntent),
            jumpPressed: player.jumpPressed,
            platformingEnabled: player.platformingEnabled,
            thrust: round(player.thrust),
            connected: player.connected,
            isEliminated: player.isEliminated,
            grounded: player.grounded,
            verticalMotion: player.verticalMotion,
            lastPlatformId: player.lastPlatformId,
            lastBounceAtMs: player.lastBounceAtMs,
            disconnectExpiresAtSessionMs: player.disconnectExpiresAtSessionMs,
            eliminationReason: player.eliminationReason,
            seq: player.lastInputSequence,
          })),
        }),
      )
      .digest("hex");

    return {
      sessionId: this.sessionId,
      world: {
        tick: this.tickCount,
        groundHeight: round(this.groundHeight),
        groundRiseSpeed: round(this.groundRiseSpeed),
        platforms,
        stateHash: stateHash.slice(0, 16),
      },
      players,
    };
  }

  private requirePlayer(playerId: string): PlayerState {
    const player = this.players.get(playerId);

    if (!player) {
      throw new Error(`Player ${playerId} is not in session ${this.sessionId}`);
    }

    return player;
  }

  private toPlayerSnapshot(player: PlayerState): PlayerSnapshot {
    return {
      playerId: player.playerId,
      x: round(player.x),
      height: round(player.height),
      velocity: round(player.velocity),
      horizontalVelocity: round(player.horizontalVelocity),
      horizontalIntent: round(player.horizontalIntent),
      connected: player.connected,
      isEliminated: player.isEliminated,
      grounded: player.grounded,
      verticalMotion: player.verticalMotion,
      lastPlatformId: player.lastPlatformId,
      lastBounceAtMs: player.lastBounceAtMs,
      lastLandingAtMs: player.lastBounceAtMs,
      reconnectExpiresAtMs: player.disconnectExpiresAtMs,
      eliminationReason: player.eliminationReason,
      lastInputSequence: player.lastInputSequence,
      survivalMs: player.survivalMs,
    };
  }

  private applyPlatformBounce(player: PlayerState, previousHeight: number): void {
    if (player.velocity >= 0) {
      return;
    }

    for (const platform of this.getVisiblePlatforms()) {
      if (previousHeight < platform.height || player.height > platform.height) {
        continue;
      }

      if (!isOnPlatform(player.x, platform)) {
        continue;
      }

      player.height = platform.height + 0.001;
      player.velocity = PLATFORM_BOUNCE_VELOCITY;
      player.lastPlatformId = platform.id;
      player.lastBounceAtMs = this.elapsedMs;
      player.grounded = false;
      player.verticalMotion = "jumping";
      return;
    }
  }

  private getVisiblePlatforms(): PlatformSnapshot[] {
    const highestPlayer = Math.max(
      this.groundHeight + VISIBLE_PLATFORM_PADDING,
      ...[...this.players.values()].map((player) => player.height + VISIBLE_PLATFORM_PADDING),
    );
    const firstIndex = Math.max(0, Math.floor((this.groundHeight - PLATFORM_BASE_HEIGHT) / PLATFORM_VERTICAL_SPACING));
    const lastIndex = Math.ceil((highestPlayer - PLATFORM_BASE_HEIGHT) / PLATFORM_VERTICAL_SPACING);
    const platforms: PlatformSnapshot[] = [];

    for (let index = firstIndex; index <= lastIndex; index += 1) {
      platforms.push({
        id: `platform-${index}`,
        height: round(PLATFORM_BASE_HEIGHT + index * PLATFORM_VERTICAL_SPACING),
        centerX: round(platformCenterX(index)),
        halfWidth: PLATFORM_HALF_WIDTH,
        kind: "rooftop",
        variant: "brick-parapet",
      });
    }

    return platforms;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round(value: number): number {
  return Number(value.toFixed(6));
}

function wrapUnit(value: number): number {
  if (value < WORLD_MIN_X) {
    return WORLD_MAX_X - ((WORLD_MIN_X - value) % WORLD_MAX_X);
  }

  if (value > WORLD_MAX_X) {
    return value % WORLD_MAX_X;
  }

  return value;
}

function platformCenterX(index: number): number {
  const normalized = (Math.sin(index * 12.9898 + 78.233) * 43758.5453) % 1;
  return 0.18 + Math.abs(normalized) * 0.64;
}

function isOnPlatform(x: number, platform: PlatformSnapshot): boolean {
  return x >= platform.centerX - platform.halfWidth && x <= platform.centerX + platform.halfWidth;
}
