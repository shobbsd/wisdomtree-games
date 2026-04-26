import type {
  LobbyLeaderboardSnapshot,
  PlayerInput,
  PlayerRunStateSnapshot,
  PlayerRunStatus,
  PlayerSnapshot,
  SessionSnapshot,
  WorldSnapshot,
} from "../types.js";
import { LeaderboardService, type RecordMatchResultOutput } from "../leaderboard/leaderboard-service.js";
import { InMemoryEventSink } from "../telemetry/event-sink.js";
import { MultiplayerSession } from "./multiplayer-session.js";

interface SessionManagerOptions {
  eventSink: InMemoryEventSink;
  leaderboard: LeaderboardService;
}

interface CreateRoomInput {
  sessionId: string;
  nowMs: number;
}

interface JoinRoomOptions {
  spawnHeight?: number;
  spawnX?: number;
  nowMs: number;
}

interface CompleteRoomOptions {
  recordedAt: number;
}

export interface ReportRunStateInput {
  status: PlayerRunStatus;
  currentScore: number;
  sequence: number;
  nowMs: number;
  displayName?: string;
  runStartedAtMs?: number;
  runEndedAtMs?: number;
}

export type ReportRunStateResult =
  | { accepted: true }
  | { accepted: false; reason: "missing_player" | "out_of_order" };

export interface RoomFlowState {
  phase: "lobby" | "in_round" | "results";
  world: WorldSnapshot;
  players: PlayerSnapshot[];
  hud: {
    byPlayerId: Record<
      string,
      {
        height: number;
        rank: number;
        playersLeft: number;
        isEliminated: boolean;
      }
    >;
  };
  standings?: Array<{
    rank: number;
    playerId: string;
    height: number;
    survivalMs: number;
  }>;
  lobbyLeaderboard: LobbyLeaderboardSnapshot;
}

export class SessionManager {
  private readonly eventSink: InMemoryEventSink;

  private readonly leaderboard: LeaderboardService;

  private readonly sessions = new Map<string, MultiplayerSession>();

  private readonly runStatesBySession = new Map<string, Map<string, PlayerRunStateSnapshot>>();

  constructor(options: SessionManagerOptions) {
    this.eventSink = options.eventSink;
    this.leaderboard = options.leaderboard;
  }

  createRoom(input: CreateRoomInput): { sessionId: string } {
    if (this.sessions.has(input.sessionId)) {
      throw new Error(`Session ${input.sessionId} already exists`);
    }

    const session = new MultiplayerSession({ sessionId: input.sessionId });
    this.sessions.set(input.sessionId, session);
    this.runStatesBySession.set(input.sessionId, new Map());

    this.eventSink.emit("session.lifecycle.created", {
      sessionId: input.sessionId,
      nowMs: input.nowMs,
    });

    return { sessionId: input.sessionId };
  }

  joinRoom(sessionId: string, playerId: string, options: JoinRoomOptions): void {
    const session = this.requireSession(sessionId);
    session.joinPlayer(playerId, options);
    this.requireRunStates(sessionId).set(playerId, {
      playerId,
      displayName: playerId,
      status: "idle",
      currentScore: 0,
      bestScore: 0,
      lastUpdateAtMs: options.nowMs,
      runStartedAtMs: null,
      runEndedAtMs: null,
      sequence: 0,
    });

    this.eventSink.emit("session.lifecycle.player_joined", {
      sessionId,
      playerId,
      nowMs: options.nowMs,
    });
  }

  submitInput(sessionId: string, playerId: string, input: PlayerInput): ReturnType<MultiplayerSession["submitInput"]> {
    const session = this.requireSession(sessionId);
    const result = session.submitInput(playerId, input);

    this.eventSink.emit(result.accepted ? "session.input.accepted" : "session.input.rejected", {
      sessionId,
      playerId,
      sequence: input.sequence,
      result,
    });

    return result;
  }

  reportRunState(sessionId: string, playerId: string, input: ReportRunStateInput): ReportRunStateResult {
    this.requireSession(sessionId);
    const runStates = this.requireRunStates(sessionId);
    const existing = runStates.get(playerId);
    if (!existing) {
      return { accepted: false, reason: "missing_player" };
    }
    if (input.sequence <= existing.sequence) {
      return { accepted: false, reason: "out_of_order" };
    }

    const normalizedScore = Math.max(0, Math.round(input.currentScore));
    const startsNewRun =
      input.status === "running" &&
      input.runStartedAtMs !== undefined &&
      input.runStartedAtMs !== existing.runStartedAtMs;
    const currentScore = startsNewRun
      ? normalizedScore
      : Math.max(existing.currentScore, normalizedScore);
    const bestScore = Math.max(existing.bestScore, currentScore);
    const next: PlayerRunStateSnapshot = {
      playerId,
      displayName: input.displayName ?? existing.displayName,
      status: input.status,
      currentScore,
      bestScore,
      lastUpdateAtMs: input.nowMs,
      runStartedAtMs:
        input.runStartedAtMs ??
        (input.status === "running" ? existing.runStartedAtMs ?? input.nowMs : existing.runStartedAtMs),
      runEndedAtMs: input.status === "dead" ? input.runEndedAtMs ?? input.nowMs : null,
      sequence: input.sequence,
    };

    runStates.set(playerId, next);
    const lobbyLeaderboard = this.buildLobbyLeaderboardSnapshot(sessionId);
    this.eventSink.emit("session.run_state.updated", {
      sessionId,
      playerId,
      status: next.status,
      currentScore: next.currentScore,
      bestScore: next.bestScore,
      sequence: next.sequence,
      updatedAt: input.nowMs,
    });
    this.eventSink.emit("session.leaderboard.updated", {
      sessionId,
      reason: "run_state_updated",
      updatedAt: input.nowMs,
      snapshot: lobbyLeaderboard.entries,
    });

    return { accepted: true };
  }

  advanceRoom(sessionId: string, deltaMs: number): void {
    const session = this.requireSession(sessionId);
    const snapshot = session.tick(deltaMs);

    this.eventSink.emit("session.lifecycle.tick", {
      sessionId,
      tick: snapshot.world.tick,
      groundHeight: snapshot.world.groundHeight,
      stateHash: snapshot.world.stateHash,
    });
  }

  completeRoom(sessionId: string, options: CompleteRoomOptions): RecordMatchResultOutput {
    const session = this.requireSession(sessionId);
    const snapshot = session.getSnapshot();

    const entries = snapshot.players.map((player) => ({
      playerId: player.playerId,
      score: Math.max(0, Math.round(player.survivalMs / 100 + player.height * 10 - (player.isEliminated ? 40 : 0))),
      survivalMs: player.survivalMs,
    }));

    const result = this.leaderboard.recordMatchResult({
      sessionId,
      recordedAt: options.recordedAt,
      entries,
    });

    this.sessions.delete(sessionId);
    this.runStatesBySession.delete(sessionId);

    this.eventSink.emit("session.lifecycle.completed", {
      sessionId,
      players: entries.length,
      recordedAt: options.recordedAt,
    });

    return result;
  }

  getSnapshot(sessionId: string): SessionSnapshot {
    return this.requireSession(sessionId).getSnapshot();
  }

  disconnectPlayer(sessionId: string, playerId: string, nowMs: number): ReturnType<MultiplayerSession["disconnectPlayer"]> {
    const result = this.requireSession(sessionId).disconnectPlayer(playerId, nowMs);
    const existingRunState = this.requireRunStates(sessionId).get(playerId);
    if (existingRunState) {
      this.requireRunStates(sessionId).set(playerId, {
        ...existingRunState,
        status: "disconnected",
        lastUpdateAtMs: nowMs,
      });
    }

    this.eventSink.emit("session.lifecycle.player_disconnected", {
      sessionId,
      playerId,
      nowMs,
      expiresAtMs: result.expiresAtMs,
    });

    return result;
  }

  reconnectPlayer(sessionId: string, resumeToken: string, nowMs: number): ReturnType<MultiplayerSession["reconnectPlayer"]> {
    const result = this.requireSession(sessionId).reconnectPlayer(resumeToken, nowMs);

    this.eventSink.emit("session.lifecycle.player_reconnected", {
      sessionId,
      playerId: result.playerId ?? null,
      connected: result.connected,
      reason: result.reason ?? null,
      nowMs,
    });

    return result;
  }

  getRoomFlowState(sessionId: string): RoomFlowState {
    const runStates = this.requireRunStates(sessionId);
    const hasReportedRunState = [...runStates.values()].some((entry) => entry.sequence > 0);
    return toRoomFlowState(
      this.getSnapshot(sessionId),
      this.buildLobbyLeaderboardSnapshot(sessionId),
      hasReportedRunState ? "lobby" : undefined,
    );
  }

  private requireSession(sessionId: string): MultiplayerSession {
    const session = this.sessions.get(sessionId);

    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    return session;
  }

  private requireRunStates(sessionId: string): Map<string, PlayerRunStateSnapshot> {
    const runStates = this.runStatesBySession.get(sessionId);
    if (!runStates) {
      throw new Error(`Session ${sessionId} not found`);
    }

    return runStates;
  }

  private buildLobbyLeaderboardSnapshot(sessionId: string): LobbyLeaderboardSnapshot {
    const runStates = this.requireRunStates(sessionId);
    const entries = [...runStates.values()]
      .sort((left, right) => {
        if (right.currentScore !== left.currentScore) {
          return right.currentScore - left.currentScore;
        }
        if (right.bestScore !== left.bestScore) {
          return right.bestScore - left.bestScore;
        }
        if (left.lastUpdateAtMs !== right.lastUpdateAtMs) {
          return left.lastUpdateAtMs - right.lastUpdateAtMs;
        }
        return left.playerId.localeCompare(right.playerId);
      })
      .map((entry, index) => ({
        ...structuredClone(entry),
        rank: index + 1,
        placementToken: `${index + 1}`,
      }));

    return {
      entries,
      updatedAt: entries.reduce((updatedAt, entry) => Math.max(updatedAt, entry.lastUpdateAtMs), 0),
    };
  }
}

function toRoomFlowState(
  snapshot: SessionSnapshot,
  lobbyLeaderboard: LobbyLeaderboardSnapshot,
  phaseOverride?: "lobby" | "in_round" | "results",
): RoomFlowState {
  const rankedPlayers = [...snapshot.players].sort((a, b) => {
    if (b.height !== a.height) {
      return b.height - a.height;
    }

    if (b.survivalMs !== a.survivalMs) {
      return b.survivalMs - a.survivalMs;
    }

    return a.playerId.localeCompare(b.playerId);
  });
  const playersLeft = snapshot.players.filter((player) => !player.isEliminated).length;
  const rankByPlayerId = new Map(rankedPlayers.map((player, index) => [player.playerId, index + 1]));
  const phase = phaseOverride ?? (snapshot.players.length > 0 && playersLeft === 0 ? "results" : "in_round");

  return {
    phase,
    world: snapshot.world,
    players: snapshot.players,
    hud: {
      byPlayerId: Object.fromEntries(
        snapshot.players.map((player) => [
          player.playerId,
          {
            height: player.height,
            rank: rankByPlayerId.get(player.playerId) ?? 1,
            playersLeft,
            isEliminated: player.isEliminated,
          },
        ]),
      ),
    },
    lobbyLeaderboard,
    ...(phase === "results"
      ? {
          standings: rankedPlayers.map((player, index) => ({
            rank: index + 1,
            playerId: player.playerId,
            height: player.height,
            survivalMs: player.survivalMs,
          })),
        }
      : {}),
  };
}
