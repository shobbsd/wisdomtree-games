import type { PlayerInput, PlayerSnapshot, SessionSnapshot, WorldSnapshot } from "../types.js";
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

export interface RoomFlowState {
  phase: "in_round" | "results";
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
}

export class SessionManager {
  private readonly eventSink: InMemoryEventSink;

  private readonly leaderboard: LeaderboardService;

  private readonly sessions = new Map<string, MultiplayerSession>();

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

    this.eventSink.emit("session.lifecycle.created", {
      sessionId: input.sessionId,
      nowMs: input.nowMs,
    });

    return { sessionId: input.sessionId };
  }

  joinRoom(sessionId: string, playerId: string, options: JoinRoomOptions): void {
    const session = this.requireSession(sessionId);
    session.joinPlayer(playerId, options);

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
    return toRoomFlowState(this.getSnapshot(sessionId));
  }

  private requireSession(sessionId: string): MultiplayerSession {
    const session = this.sessions.get(sessionId);

    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    return session;
  }
}

function toRoomFlowState(snapshot: SessionSnapshot): RoomFlowState {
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
  const phase = snapshot.players.length > 0 && playersLeft === 0 ? "results" : "in_round";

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
