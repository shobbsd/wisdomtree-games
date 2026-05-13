import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import type {
  PlatformSnapshot,
  PlayerInput,
  PlayerSnapshot,
  PlayerVerticalMotion,
  SessionSnapshot,
} from "../types.js";
import {
  INTEGRITY_RULE_IDS,
  resolveSessionIntegrityConfig,
  type RuntimeIntegrityViolation,
  type SessionIntegrityConfig,
} from "./session-integrity.js";
import {
  buildPlatformSnapshot,
  buildVisiblePlatformSnapshots,
  platformIndexForHeight as getPlatformIndexForHeight,
} from "./platform-generation.js";
import {
  DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
  stepPlatformerMovement,
  type PlatformerMovementConfig,
} from "./platformer-movement.js";

interface MultiplayerSessionOptions {
  sessionId: string;
  maxPlayers?: number;
  groundStartSpeed?: number;
  groundAccelerationPerSecond?: number;
  groundMaxSpeed?: number;
  reconnectGraceMs?: number;
  reconnectTokenSecret?: string;
  reconnectTokenReplayRetentionMs?: number;
  gravityPerSecond?: number;
  horizontalAccelerationPerSecond?: number;
  horizontalFrictionPerSecond?: number;
  horizontalMaxSpeed?: number;
  jumpVelocity?: number;
  gravityUpPerSecond?: number;
  gravityDownPerSecond?: number;
  shortHopGravityMultiplier?: number;
  terminalFallVelocity?: number;
  jumpBufferMs?: number;
  coyoteTimeMs?: number;
  landingEpsilon?: number;
  platformStartHeight?: number;
  platformSpacing?: number;
  platformHalfWidth?: number;
  playerInputRateLimitPerSecond?: number;
  roomInputRateLimitPerSecond?: number;
  inputRateWindowMs?: number;
  integrityConfig?: Partial<SessionIntegrityConfig>;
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
  thrust: number;
  horizontalVelocity: number;
  horizontalIntent: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  platformingEnabled: boolean;
  grounded: boolean;
  verticalMotion: PlayerVerticalMotion;
  lastPlatformId: string | null;
  lastBounceAtMs: number | null;
  lastGroundedAtMs: number | null;
  lastJumpPressedAtMs: number | null;
  lastLandingAtMs: number | null;
  connected: boolean;
  isEliminated: boolean;
  eliminationReason: "ground" | "disconnected" | null;
  lastInputSequence: number;
  survivalMs: number;
  disconnectExpiresAtMs: number | null;
  disconnectExpiresAtSessionMs: number | null;
  resumeToken: string | null;
  resumeTokenId: string | null;
}

export interface DisconnectResult {
  playerId: string;
  resumeToken: string;
  expiresAtMs: number;
}

export interface ReconnectResult {
  connected: boolean;
  playerId?: string;
  reason?: "unknown_token" | "token_expired" | "token_replayed";
}

export interface ExpiredReconnectRecord {
  playerId: string;
  expiredAtMs: number;
}

interface ReconnectTokenPayload {
  v: 1;
  sid: string;
  pid: string;
  jti: string;
  exp: number;
}

interface ReconnectTokenRecord {
  playerId: string;
  expiresAtMs: number;
  state: "active" | "consumed" | "expired";
}

interface InputRateWindow {
  windowStartMs: number;
  count: number;
}

const DEFAULT_PLAYER_X = 0.5;
const PLAYER_MIN_X = 0.04;
const PLAYER_MAX_X = 0.96;
const PLATFORM_START_HEIGHT = 0.8;
const PLATFORM_SPACING = 1.2;
const PLATFORM_HALF_WIDTH = 0.18;
const PLATFORM_VIEW_PADDING = 2;
const DEFAULT_HORIZONTAL_ACCELERATION = 3.8;
const DEFAULT_HORIZONTAL_FRICTION = 5.5;
const DEFAULT_HORIZONTAL_MAX_SPEED = 0.8;
const DEFAULT_JUMP_VELOCITY = 4.8;

export type SubmitInputResult =
  | { accepted: true }
  | {
      accepted: false;
      reason:
        | "impossible_input"
        | "stale"
        | "out_of_order"
        | "missing_player"
        | "disconnected"
        | "eliminated"
        | "rate_limited_player"
        | "rate_limited_room";
    };

export class MultiplayerSession {
  readonly sessionId: string;

  private readonly maxPlayers: number | null;

  private readonly reconnectGraceMs: number;

  private readonly groundAccelerationPerSecond: number;

  private readonly groundMaxSpeed: number;

  private readonly gravityPerSecond: number;

  private readonly platformerMovementConfig: PlatformerMovementConfig;

  private readonly platformStartHeight: number;

  private readonly platformSpacing: number;

  private readonly platformHalfWidth: number;

  private readonly reconnectTokenSecret: Buffer;

  private readonly reconnectTokenReplayRetentionMs: number;

  private readonly inputRateWindowMs: number;

  private readonly playerInputRateLimitPerWindow: number;

  private readonly roomInputRateLimitPerWindow: number;

  private readonly integrityConfig: SessionIntegrityConfig;

  private readonly players = new Map<string, PlayerState>();

  private readonly reconnectTokensById = new Map<string, ReconnectTokenRecord>();

  private readonly playerInputWindows = new Map<string, InputRateWindow>();

  private readonly roomInputWindow: InputRateWindow = {
    windowStartMs: 0,
    count: 0,
  };

  private tickCount = 0;

  private groundHeight = 0;

  private groundRiseSpeed: number;

  private elapsedMs = 0;

  private readonly runtimeIntegrityViolations: RuntimeIntegrityViolation[] = [];

  constructor(options: MultiplayerSessionOptions) {
    this.sessionId = options.sessionId;
    if (options.maxPlayers !== undefined) {
      if (!Number.isInteger(options.maxPlayers) || options.maxPlayers < 1) {
        throw new Error("maxPlayers must be positive integer");
      }
      this.maxPlayers = options.maxPlayers;
    } else {
      this.maxPlayers = null;
    }
    this.reconnectGraceMs = options.reconnectGraceMs ?? 30_000;
    this.reconnectTokenReplayRetentionMs = options.reconnectTokenReplayRetentionMs ?? 60_000;

    const reconnectTokenSeed = options.reconnectTokenSecret ?? randomBytes(32).toString("hex");
    this.reconnectTokenSecret = createHash("sha256").update(reconnectTokenSeed).digest();

    this.groundRiseSpeed = options.groundStartSpeed ?? 0.5;
    this.groundAccelerationPerSecond = options.groundAccelerationPerSecond ?? 0.12;
    this.groundMaxSpeed = options.groundMaxSpeed ?? 4.5;
    this.gravityPerSecond = options.gravityPerSecond ?? 1.5;
    this.platformStartHeight = options.platformStartHeight ?? PLATFORM_START_HEIGHT;
    this.platformSpacing = options.platformSpacing ?? PLATFORM_SPACING;
    this.platformHalfWidth = options.platformHalfWidth ?? PLATFORM_HALF_WIDTH;
    this.platformerMovementConfig = {
      ...DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
      minX: PLAYER_MIN_X,
      maxX: PLAYER_MAX_X,
      horizontalAccelerationPerSecond:
        options.horizontalAccelerationPerSecond ?? DEFAULT_HORIZONTAL_ACCELERATION,
      horizontalFrictionPerSecond: options.horizontalFrictionPerSecond ?? DEFAULT_HORIZONTAL_FRICTION,
      horizontalMaxSpeed: options.horizontalMaxSpeed ?? DEFAULT_HORIZONTAL_MAX_SPEED,
      gravityUpPerSecond:
        options.gravityUpPerSecond ??
        options.gravityPerSecond ??
        DEFAULT_PLATFORMER_MOVEMENT_CONFIG.gravityUpPerSecond,
      gravityDownPerSecond:
        options.gravityDownPerSecond ??
        options.gravityPerSecond ??
        DEFAULT_PLATFORMER_MOVEMENT_CONFIG.gravityDownPerSecond,
      shortHopGravityMultiplier:
        options.shortHopGravityMultiplier ??
        DEFAULT_PLATFORMER_MOVEMENT_CONFIG.shortHopGravityMultiplier,
      terminalFallVelocity:
        options.terminalFallVelocity ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.terminalFallVelocity,
      jumpVelocity: options.jumpVelocity ?? DEFAULT_JUMP_VELOCITY,
      jumpBufferMs: options.jumpBufferMs ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.jumpBufferMs,
      coyoteTimeMs: options.coyoteTimeMs ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.coyoteTimeMs,
      landingEpsilon: options.landingEpsilon ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.landingEpsilon,
    };

    this.inputRateWindowMs = Math.max(100, Math.floor(options.inputRateWindowMs ?? 1_000));
    this.playerInputRateLimitPerWindow = toPerWindowLimit(
      options.playerInputRateLimitPerSecond ?? 20,
      this.inputRateWindowMs,
    );
    this.roomInputRateLimitPerWindow = toPerWindowLimit(
      options.roomInputRateLimitPerSecond ?? 120,
      this.inputRateWindowMs,
    );
    this.integrityConfig = resolveSessionIntegrityConfig(options.integrityConfig);
  }

  joinPlayer(playerId: string, options: JoinPlayerOptions): PlayerSnapshot {
    if (this.players.has(playerId)) {
      throw new Error(`Player ${playerId} already joined`);
    }
    if (this.maxPlayers !== null && this.players.size >= this.maxPlayers) {
      throw new Error(`Session ${this.sessionId} is full`);
    }

    const spawnX = clamp(options.spawnX ?? DEFAULT_PLAYER_X, PLAYER_MIN_X, PLAYER_MAX_X);
    const spawnHeight = options.spawnHeight ?? 5;
    const spawnPlatform = this.findStandingPlatform({
      height: spawnHeight,
      x: spawnX,
    });

    const state: PlayerState = {
      playerId,
      x: spawnX,
      height: spawnPlatform?.height ?? spawnHeight,
      velocity: 0,
      thrust: 0,
      horizontalVelocity: 0,
      horizontalIntent: 0,
      jumpPressed: false,
      jumpHeld: false,
      platformingEnabled: false,
      grounded: spawnPlatform !== null,
      verticalMotion: spawnPlatform ? "grounded" : "falling",
      lastPlatformId: spawnPlatform?.id ?? null,
      lastBounceAtMs: null,
      lastGroundedAtMs: spawnPlatform ? this.elapsedMs : null,
      lastJumpPressedAtMs: null,
      lastLandingAtMs: null,
      connected: true,
      isEliminated: false,
      eliminationReason: null,
      lastInputSequence: 0,
      survivalMs: 0,
      disconnectExpiresAtMs: null,
      disconnectExpiresAtSessionMs: null,
      resumeToken: null,
      resumeTokenId: null,
    };

    this.players.set(playerId, state);

    return this.toPlayerSnapshot(state);
  }

  disconnectPlayer(playerId: string, nowMs: number): DisconnectResult {
    const player = this.requirePlayer(playerId);
    this.pruneReconnectTokenRecords(nowMs);

    if (player.isEliminated) {
      throw new Error(`Player ${playerId} is already eliminated`);
    }
    if (!player.connected) {
      throw new Error(`Player ${playerId} is already disconnected`);
    }

    const tokenId = randomUUID();
    const expiresAtMs = nowMs + this.reconnectGraceMs;
    const resumeToken = this.buildReconnectToken({
      v: 1,
      sid: this.sessionId,
      pid: playerId,
      jti: tokenId,
      exp: expiresAtMs,
    });

    player.connected = false;
    player.disconnectExpiresAtMs = expiresAtMs;
    player.disconnectExpiresAtSessionMs = this.elapsedMs + this.reconnectGraceMs;
    player.resumeToken = resumeToken;
    player.resumeTokenId = tokenId;

    this.reconnectTokensById.set(tokenId, {
      playerId,
      expiresAtMs,
      state: "active",
    });

    return {
      playerId,
      resumeToken,
      expiresAtMs,
    };
  }

  reconnectPlayer(resumeToken: string, nowMs: number, expectedPlayerId?: string): ReconnectResult {
    this.pruneReconnectTokenRecords(nowMs);

    const tokenPayload = this.decodeAndVerifyReconnectToken(resumeToken);
    if (!tokenPayload) {
      return {
        connected: false,
        reason: "unknown_token",
      };
    }

    if (expectedPlayerId && tokenPayload.pid !== expectedPlayerId) {
      return {
        connected: false,
        reason: "unknown_token",
      };
    }

    const tokenRecord = this.reconnectTokensById.get(tokenPayload.jti);
    if (!tokenRecord) {
      if (nowMs > tokenPayload.exp) {
        return {
          connected: false,
          reason: "token_expired",
          playerId: tokenPayload.pid,
        };
      }

      return {
        connected: false,
        reason: "unknown_token",
      };
    }

    if (tokenRecord.state === "consumed") {
      return {
        connected: false,
        reason: "token_replayed",
        playerId: tokenRecord.playerId,
      };
    }

    if (tokenRecord.state === "expired") {
      const player = this.players.get(tokenRecord.playerId);
      if (
        player &&
        !player.isEliminated &&
        player.resumeTokenId === tokenPayload.jti &&
        player.disconnectExpiresAtMs !== null
      ) {
        this.markEliminated(player, "disconnected", nowMs);
      }

      return {
        connected: false,
        reason: "token_expired",
        playerId: tokenRecord.playerId,
      };
    }

    const player = this.players.get(tokenPayload.pid);
    if (!player || player.resumeToken !== resumeToken || player.resumeTokenId !== tokenPayload.jti) {
      return {
        connected: false,
        reason: "unknown_token",
      };
    }

    if (
      player.disconnectExpiresAtMs === null ||
      nowMs > player.disconnectExpiresAtMs ||
      nowMs > tokenPayload.exp
    ) {
      this.markEliminated(player, "disconnected", nowMs);

      return {
        connected: false,
        reason: "token_expired",
        playerId: player.playerId,
      };
    }

    player.connected = true;
    player.resumeToken = null;
    player.resumeTokenId = null;
    player.disconnectExpiresAtMs = null;
    player.disconnectExpiresAtSessionMs = null;

    this.markReconnectTokenState(tokenPayload.jti, "consumed", nowMs, player.playerId);

    return {
      connected: true,
      playerId: player.playerId,
    };
  }

  resolveExpiredReconnects(nowMs: number): ExpiredReconnectRecord[] {
    this.pruneReconnectTokenRecords(nowMs);
    const expired: ExpiredReconnectRecord[] = [];

    for (const player of this.players.values()) {
      if (player.isEliminated || player.connected || player.disconnectExpiresAtMs === null) {
        continue;
      }

      if (nowMs > player.disconnectExpiresAtMs) {
        const expiredAtMs = player.disconnectExpiresAtMs;
        this.markEliminated(player, "disconnected", nowMs);
        expired.push({
          playerId: player.playerId,
          expiredAtMs,
        });
      }
    }

    return expired;
  }

  submitInput(playerId: string, input: PlayerInput, nowMs = Date.now()): SubmitInputResult {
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

    if (
      this.integrityConfig.enforceInputEnvelope &&
      (!Number.isInteger(input.sequence) ||
        input.sequence < 1 ||
        !Number.isFinite(input.thrust) ||
        input.thrust < -1 ||
        input.thrust > 1 ||
        (input.horizontal !== undefined &&
          (!Number.isFinite(input.horizontal) || input.horizontal < -1 || input.horizontal > 1)) ||
        (input.jumpPressed !== undefined && typeof input.jumpPressed !== "boolean"))
    ) {
      return { accepted: false, reason: "impossible_input" };
    }

    const limitReason = this.consumeInputBudget(playerId, nowMs);
    if (limitReason) {
      return { accepted: false, reason: limitReason };
    }

    if (input.sequence <= player.lastInputSequence) {
      return { accepted: false, reason: "stale" };
    }

    if (input.sequence !== player.lastInputSequence + 1) {
      return { accepted: false, reason: "out_of_order" };
    }

    player.lastInputSequence = input.sequence;
    player.thrust = clamp(input.thrust, -1, 1);
    if (input.horizontal !== undefined || input.jumpPressed !== undefined || input.thrust >= 0.95) {
      player.platformingEnabled = true;
    }
    player.horizontalIntent = clamp(input.horizontal ?? 0, -1, 1);
    const nextJumpHeld = input.jumpPressed === true || input.thrust >= 0.95;
    player.jumpPressed = nextJumpHeld && !player.jumpHeld;
    player.jumpHeld = nextJumpHeld;

    return { accepted: true };
  }

  tick(deltaMs: number): SessionSnapshot {
    if (deltaMs <= 0) {
      return this.getSnapshot();
    }

    const deltaSeconds = deltaMs / 1000;

    this.elapsedMs += deltaMs;
    this.tickCount += 1;
    this.groundRiseSpeed = Math.min(
      this.groundMaxSpeed,
      this.groundRiseSpeed + this.groundAccelerationPerSecond * deltaSeconds,
    );
    this.groundHeight += this.groundRiseSpeed * deltaSeconds;

    for (const player of this.players.values()) {
      if (
        this.integrityConfig.enforceMovementInvariants &&
        player.isEliminated &&
        (Math.abs(player.velocity) > Number.EPSILON || Math.abs(player.thrust) > Number.EPSILON)
      ) {
        this.runtimeIntegrityViolations.push({
          playerId: player.playerId,
          ruleId: INTEGRITY_RULE_IDS.impossibleMovementPostElimMutation,
          category: "movement",
          severity: "critical",
          action: "sanitize_state",
          threshold: 0,
          evidence: {
            velocity: round(player.velocity),
            thrust: round(player.thrust),
            tick: this.tickCount,
          },
          detectedAt: Date.now(),
        });
        player.velocity = 0;
        player.thrust = 0;
      }

      if (player.isEliminated) {
        continue;
      }

      if (
        !player.connected &&
        player.disconnectExpiresAtSessionMs !== null &&
        this.elapsedMs > player.disconnectExpiresAtSessionMs
      ) {
        this.markEliminated(player, "disconnected");
        continue;
      }

      const preTickVelocity = player.velocity;
      const preTickHeight = player.height;
      const movementResult = stepPlatformerMovement({
        config: this.platformerMovementConfig,
        deltaMs,
        nowMs: this.elapsedMs,
        platforms: this.buildCollisionPlatformsForPlayer(player, deltaMs),
        state: {
          x: player.x,
          height: player.height,
          velocity: player.velocity,
          horizontalVelocity: player.horizontalVelocity,
          horizontalIntent: player.horizontalIntent,
          jumpPressed: player.jumpPressed,
          jumpHeld: player.jumpHeld,
          connected: player.connected,
          grounded: player.grounded,
          lastGroundedAtMs: player.lastGroundedAtMs,
          lastJumpPressedAtMs: player.lastJumpPressedAtMs,
          lastLandingAtMs: player.lastLandingAtMs,
          lastPlatformId: player.lastPlatformId,
        },
      });

      player.x = movementResult.x;
      player.height = movementResult.height;
      player.velocity = movementResult.velocity;
      player.horizontalVelocity = movementResult.horizontalVelocity;
      player.horizontalIntent = movementResult.horizontalIntent;
      player.jumpHeld = movementResult.jumpHeld;
      player.grounded = movementResult.grounded;
      player.verticalMotion = movementResult.verticalMotion;
      player.lastPlatformId = movementResult.lastPlatformId;
      player.lastGroundedAtMs = movementResult.lastGroundedAtMs;
      player.lastJumpPressedAtMs = movementResult.lastJumpPressedAtMs;
      player.lastLandingAtMs = movementResult.lastLandingAtMs;
      player.survivalMs += deltaMs;

      if (this.integrityConfig.enforceMovementInvariants) {
        this.captureKinematicIntegrityViolations({
          player,
          deltaSeconds,
          preTickHeight,
          preTickVelocity,
          didJump: movementResult.didJump,
          didLand: movementResult.didLand,
        });
      }

      if (player.height <= this.groundHeight) {
        player.height = this.groundHeight;
        player.velocity = 0;
        player.horizontalVelocity = 0;
        player.grounded = true;
        player.verticalMotion = "grounded";
        this.markEliminated(player, "ground");
      }

      player.jumpPressed = false;
    }

    return this.getSnapshot();
  }

  getSnapshot(): SessionSnapshot {
    const playerStates = [...this.players.values()].sort((a, b) => a.playerId.localeCompare(b.playerId));
    const players = playerStates.map((player) => this.toPlayerSnapshot(player));
    const platforms = this.buildVisiblePlatforms(players);

    const stateHash = createHash("sha256")
      .update(
        JSON.stringify({
          tick: this.tickCount,
          groundHeight: round(this.groundHeight),
          groundRiseSpeed: round(this.groundRiseSpeed),
          platformSimulation: {
            startHeight: round(this.platformStartHeight),
            spacing: round(this.platformSpacing),
            halfWidth: round(this.platformHalfWidth),
          },
          players: playerStates.map((player) => ({
            playerId: player.playerId,
            x: round(player.x),
            height: round(player.height),
            velocity: round(player.velocity),
            thrust: round(player.thrust),
            horizontalVelocity: round(player.horizontalVelocity),
            horizontalIntent: round(player.horizontalIntent),
            jumpPressed: player.jumpPressed,
            jumpHeld: player.jumpHeld,
            platformingEnabled: player.platformingEnabled,
            grounded: player.grounded,
            verticalMotion: player.verticalMotion,
            lastPlatformId: player.lastPlatformId,
            lastBounceAtMs: player.lastBounceAtMs,
            lastGroundedAtMs: player.lastGroundedAtMs,
            lastJumpPressedAtMs: player.lastJumpPressedAtMs,
            lastLandingAtMs: player.lastLandingAtMs,
            connected: player.connected,
            isEliminated: player.isEliminated,
            eliminationReason: player.eliminationReason,
            seq: player.lastInputSequence,
            reconnectExpiresInSessionMs:
              player.disconnectExpiresAtSessionMs === null
                ? null
                : Math.max(0, round(player.disconnectExpiresAtSessionMs - this.elapsedMs)),
          })),
          platforms: platforms.map((platform) => platform.id),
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

  drainIntegrityViolations(): RuntimeIntegrityViolation[] {
    if (this.runtimeIntegrityViolations.length === 0) {
      return [];
    }

    const drained = [...this.runtimeIntegrityViolations];
    this.runtimeIntegrityViolations.length = 0;
    return drained;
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
      grounded: player.grounded,
      verticalMotion: player.verticalMotion,
      lastPlatformId: player.lastPlatformId,
      lastBounceAtMs: player.lastBounceAtMs,
      lastLandingAtMs: player.lastLandingAtMs,
      connected: player.connected,
      reconnectExpiresAtMs: player.disconnectExpiresAtMs,
      isEliminated: player.isEliminated,
      eliminationReason: player.eliminationReason,
      lastInputSequence: player.lastInputSequence,
      survivalMs: player.survivalMs,
    };
  }

  private markEliminated(player: PlayerState, reason: "ground" | "disconnected", nowMs = Date.now()): void {
    if (reason === "disconnected" && player.resumeTokenId) {
      this.markReconnectTokenState(player.resumeTokenId, "expired", nowMs, player.playerId);
    }

    player.isEliminated = true;
    player.eliminationReason = reason;
    player.connected = false;
    player.thrust = 0;
    player.horizontalIntent = 0;
    player.horizontalVelocity = 0;
    player.jumpPressed = false;
    player.jumpHeld = false;
    player.grounded = true;
    player.verticalMotion = "grounded";
    player.resumeToken = null;
    player.resumeTokenId = null;
    player.disconnectExpiresAtSessionMs = null;
    if (reason === "ground") {
      player.disconnectExpiresAtMs = null;
      player.grounded = true;
      player.verticalMotion = "grounded";
    } else {
      player.grounded = false;
      player.verticalMotion = player.velocity > 0 ? "jumping" : "falling";
    }
  }

  private buildReconnectToken(payload: ReconnectTokenPayload): string {
    const payloadSegment = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const signatureSegment = createHmac("sha256", this.reconnectTokenSecret)
      .update(payloadSegment)
      .digest("base64url");

    return `pc1.${payloadSegment}.${signatureSegment}`;
  }

  private decodeAndVerifyReconnectToken(token: string): ReconnectTokenPayload | null {
    const segments = token.split(".");
    if (segments.length !== 3 || segments[0] !== "pc1") {
      return null;
    }

    const payloadSegment = segments[1];
    const signatureSegment = segments[2];
    const expectedSignature = createHmac("sha256", this.reconnectTokenSecret)
      .update(payloadSegment)
      .digest("base64url");

    if (!secureEqual(signatureSegment, expectedSignature)) {
      return null;
    }

    try {
      const payload = JSON.parse(Buffer.from(payloadSegment, "base64url").toString("utf8")) as Partial<ReconnectTokenPayload>;
      if (
        payload.v !== 1 ||
        payload.sid !== this.sessionId ||
        typeof payload.pid !== "string" ||
        typeof payload.jti !== "string" ||
        typeof payload.exp !== "number"
      ) {
        return null;
      }

      return {
        v: 1,
        sid: payload.sid,
        pid: payload.pid,
        jti: payload.jti,
        exp: payload.exp,
      };
    } catch {
      return null;
    }
  }

  private markReconnectTokenState(
    tokenId: string,
    nextState: ReconnectTokenRecord["state"],
    nowMs: number,
    playerId: string,
  ): void {
    const existing = this.reconnectTokensById.get(tokenId);
    if (!existing) {
      return;
    }

    const expiresAtMs = existing.expiresAtMs;
    if (nextState === "expired" && existing.state === "consumed") {
      return;
    }

    this.reconnectTokensById.set(tokenId, {
      playerId: existing.playerId || playerId,
      expiresAtMs,
      state: nextState,
    });

    if (nowMs > expiresAtMs + this.reconnectTokenReplayRetentionMs) {
      this.reconnectTokensById.delete(tokenId);
    }
  }

  private pruneReconnectTokenRecords(nowMs: number): void {
    for (const [tokenId, record] of this.reconnectTokensById.entries()) {
      if (record.state === "active" && nowMs > record.expiresAtMs) {
        this.reconnectTokensById.set(tokenId, {
          ...record,
          state: "expired",
        });
        continue;
      }

      if (record.state !== "active" && nowMs > record.expiresAtMs + this.reconnectTokenReplayRetentionMs) {
        this.reconnectTokensById.delete(tokenId);
      }
    }
  }

  private consumeInputBudget(
    playerId: string,
    nowMs: number,
  ): "rate_limited_player" | "rate_limited_room" | null {
    const playerWindow = this.getOrCreatePlayerRateWindow(playerId, nowMs);
    this.refreshRateWindow(this.roomInputWindow, nowMs);

    if (playerWindow.count >= this.playerInputRateLimitPerWindow) {
      return "rate_limited_player";
    }
    if (this.roomInputWindow.count >= this.roomInputRateLimitPerWindow) {
      return "rate_limited_room";
    }

    playerWindow.count += 1;
    this.roomInputWindow.count += 1;

    return null;
  }

  private getOrCreatePlayerRateWindow(playerId: string, nowMs: number): InputRateWindow {
    const existing = this.playerInputWindows.get(playerId);
    if (existing) {
      this.refreshRateWindow(existing, nowMs);
      return existing;
    }

    const created: InputRateWindow = {
      windowStartMs: nowMs,
      count: 0,
    };
    this.playerInputWindows.set(playerId, created);
    return created;
  }

  private refreshRateWindow(window: InputRateWindow, nowMs: number): void {
    if (nowMs < window.windowStartMs || nowMs - window.windowStartMs >= this.inputRateWindowMs) {
      window.windowStartMs = nowMs;
      window.count = 0;
    }
  }

  private findStandingPlatform(input: { height: number; x: number }): PlatformSnapshot | null {
    const centerIndex = this.platformIndexForHeight(input.height);
    for (let index = centerIndex - 1; index <= centerIndex + 1; index += 1) {
      const platform = this.buildPlatform(Math.max(0, index));
      if (
        Math.abs(input.height - platform.height) <= this.platformerMovementConfig.landingEpsilon &&
        Math.abs(input.x - platform.centerX) <= platform.halfWidth
      ) {
        return platform;
      }
    }

    return null;
  }

  private buildCollisionPlatformsForPlayer(player: PlayerState, deltaMs: number): PlatformSnapshot[] {
    const deltaSeconds = deltaMs / 1000;
    const heightRange = Math.max(
      this.platformSpacing * 2,
      Math.abs(player.velocity) * deltaSeconds +
        Math.abs(this.platformerMovementConfig.terminalFallVelocity) * deltaSeconds +
        this.platformerMovementConfig.jumpVelocity * deltaSeconds +
        this.platformerMovementConfig.landingEpsilon,
    );
    const startIndex = this.platformIndexForHeight(player.height - heightRange) - 1;
    const endIndex = this.platformIndexForHeight(player.height + heightRange) + 1;
    const platforms: PlatformSnapshot[] = [];

    for (let index = Math.max(0, startIndex); index <= endIndex; index += 1) {
      platforms.push(this.buildPlatform(index));
    }

    return platforms;
  }

  private buildVisiblePlatforms(players: PlayerSnapshot[]): PlatformSnapshot[] {
    const maxPlayerHeight = players.reduce(
      (maxHeight, player) => Math.max(maxHeight, player.height),
      this.groundHeight + 5,
    );

    return buildVisiblePlatformSnapshots({
      startHeight: this.platformStartHeight,
      spacing: this.platformSpacing,
      baseHalfWidth: this.platformHalfWidth,
      groundHeight: this.groundHeight,
      maxPlayerHeight,
      viewPadding: PLATFORM_VIEW_PADDING,
    });
  }

  private platformIndexForHeight(height: number): number {
    return getPlatformIndexForHeight({
      startHeight: this.platformStartHeight,
      spacing: this.platformSpacing,
      baseHalfWidth: this.platformHalfWidth,
      height,
    });
  }

  private buildPlatform(index: number): PlatformSnapshot {
    return buildPlatformSnapshot({
      startHeight: this.platformStartHeight,
      spacing: this.platformSpacing,
      baseHalfWidth: this.platformHalfWidth,
      index: Math.max(0, index),
    });
  }

  private captureKinematicIntegrityViolations(input: {
    player: PlayerState;
    deltaSeconds: number;
    preTickHeight: number;
    preTickVelocity: number;
    didJump: boolean;
    didLand: boolean;
  }): void {
    const maxAccelerationMagnitude = Math.max(
      this.platformerMovementConfig.gravityUpPerSecond *
        this.platformerMovementConfig.shortHopGravityMultiplier,
      this.platformerMovementConfig.gravityDownPerSecond,
    );
    const velocityDelta = Math.abs(input.player.velocity - input.preTickVelocity);
    const serverAuthoredVelocityDelta =
      (input.didJump ? this.platformerMovementConfig.jumpVelocity : 0) +
      (input.didLand ? Math.abs(input.preTickVelocity) + this.platformerMovementConfig.landingEpsilon : 0);
    const velocityCap =
      maxAccelerationMagnitude *
        input.deltaSeconds *
        (1 + this.integrityConfig.movementVelocitySlackPct) +
      serverAuthoredVelocityDelta;

    if (velocityDelta > velocityCap) {
      this.runtimeIntegrityViolations.push({
        playerId: input.player.playerId,
        ruleId: INTEGRITY_RULE_IDS.impossibleMovementVelocityDelta,
        category: "movement",
        severity: "critical",
        action: "quarantine_session",
        threshold: round(velocityCap),
        evidence: {
          observedVelocityDelta: round(velocityDelta),
          preTickVelocity: round(input.preTickVelocity),
          postTickVelocity: round(input.player.velocity),
          tick: this.tickCount,
        },
        detectedAt: Date.now(),
      });
    }

    const heightDelta = Math.abs(input.player.height - input.preTickHeight);
    const heightCap =
      Math.abs(input.preTickVelocity) * input.deltaSeconds +
      0.5 * maxAccelerationMagnitude * input.deltaSeconds * input.deltaSeconds +
      this.integrityConfig.movementHeightSlackUnits +
      (input.didLand ? this.platformerMovementConfig.landingEpsilon : 0);

    if (heightDelta > heightCap) {
      this.runtimeIntegrityViolations.push({
        playerId: input.player.playerId,
        ruleId: INTEGRITY_RULE_IDS.impossibleMovementHeightDelta,
        category: "movement",
        severity: "critical",
        action: "quarantine_session",
        threshold: round(heightCap),
        evidence: {
          observedHeightDelta: round(heightDelta),
          preTickHeight: round(input.preTickHeight),
          postTickHeight: round(input.player.height),
          tick: this.tickCount,
        },
        detectedAt: Date.now(),
      });
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function secureEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function toPerWindowLimit(limitPerSecond: number, windowMs: number): number {
  const normalizedLimit = Math.max(1, limitPerSecond);
  return Math.max(1, Math.floor((normalizedLimit * windowMs) / 1000));
}

function round(value: number): number {
  return Number(value.toFixed(6));
}
