import { describe, expect, it } from "vitest";

import { chooseBotThrust, shouldCompleteRound } from "../src/playable/runtime-helpers";
import type { PlayerSnapshot } from "../src/types";

describe("playable runtime helpers", () => {
  it("chooses upward thrust for low active players and eases off when safely above ground", () => {
    expect(chooseBotThrust(player({ height: 1.2, velocity: -0.4 }), 1)).toBe(1);
    expect(chooseBotThrust(player({ height: 4.5, velocity: 0.6 }), 1)).toBeLessThanOrEqual(0);
    expect(chooseBotThrust(player({ height: 1.2, isEliminated: true }), 1)).toBe(0);
    expect(chooseBotThrust(player({ height: 1.2, connected: false }), 1)).toBe(0);
  });

  it("completes when all players are eliminated or the max tick count is reached", () => {
    const active = player({ playerId: "active", isEliminated: false });
    const eliminated = player({ playerId: "done", isEliminated: true });

    expect(shouldCompleteRound([active, eliminated], 10, 20)).toBe(false);
    expect(shouldCompleteRound([eliminated], 10, 20)).toBe(true);
    expect(shouldCompleteRound([active], 20, 20)).toBe(true);
    expect(shouldCompleteRound([], 1, 20)).toBe(false);
  });
});

function player(overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot {
  return {
    playerId: "player-a",
    x: 0.5,
    height: 4,
    velocity: 0,
    horizontalVelocity: 0,
    horizontalIntent: 0,
    connected: true,
    isEliminated: false,
    grounded: false,
    verticalMotion: "falling",
    lastPlatformId: null,
    lastBounceAtMs: null,
    reconnectExpiresAtMs: null,
    eliminationReason: null,
    lastInputSequence: 0,
    survivalMs: 0,
    ...overrides,
  };
}
