export interface PlayerInput {
  sequence: number;
  thrust: number;
  horizontal?: number;
  jumpPressed?: boolean;
}

export type PlayerVerticalMotion = "grounded" | "jumping" | "falling";

export interface PlatformSnapshot {
  id: string;
  height: number;
  centerX: number;
  halfWidth: number;
}

export interface PlayerSnapshot {
  playerId: string;
  x: number;
  height: number;
  velocity: number;
  horizontalVelocity: number;
  horizontalIntent: number;
  connected: boolean;
  isEliminated: boolean;
  grounded: boolean;
  verticalMotion: PlayerVerticalMotion;
  lastPlatformId: string | null;
  lastBounceAtMs: number | null;
  reconnectExpiresAtMs: number | null;
  eliminationReason: "ground" | "disconnected" | null;
  lastInputSequence: number;
  survivalMs: number;
}

export interface WorldSnapshot {
  tick: number;
  groundHeight: number;
  groundRiseSpeed: number;
  platforms: PlatformSnapshot[];
  stateHash: string;
}

export interface SessionSnapshot {
  sessionId: string;
  world: WorldSnapshot;
  players: PlayerSnapshot[];
}

export interface MatchResultEntry {
  playerId: string;
  score: number;
  survivalMs: number;
}
