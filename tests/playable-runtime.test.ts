import { describe, expect, it } from "vitest";

import { chooseBotIntent, shouldCompleteRound } from "../src/playable/runtime-helpers";
import type { PlayerSnapshot, WorldSnapshot } from "../src/types";

describe("playable runtime helpers", () => {
  it("presses jump from grounded platform contact toward the next platform", () => {
    expect(
      chooseBotIntent(
        player({ x: 0.2, height: 2, grounded: true, verticalMotion: "grounded", lastPlatformId: "platform-0" }),
        world({
          platforms: [
            platform({ id: "platform-0", height: 2, centerX: 0.2 }),
            platform({ id: "platform-2", height: 4, centerX: 0.75 }),
            platform({ id: "platform-3", height: 6, centerX: 0.1 })
          ]
        })
      )
    ).toEqual({ thrust: 0, horizontal: 1, jumpPressed: true });
  });

  it("does not press jump while airborne but still aims horizontally", () => {
    expect(
      chooseBotIntent(
        player({ x: 0.8, height: 2.5, grounded: false, verticalMotion: "falling" }),
        world({ platforms: [platform({ id: "platform-1", height: 4, centerX: 0.2 })] })
      )
    ).toEqual({ thrust: 0, horizontal: -1, jumpPressed: false });
  });

  it("idles eliminated and disconnected players", () => {
    const expectedIdle = { thrust: 0, horizontal: 0, jumpPressed: false };

    expect(chooseBotIntent(player({ isEliminated: true }), world())).toEqual(expectedIdle);
    expect(chooseBotIntent(player({ connected: false }), world())).toEqual(expectedIdle);
    expect(chooseBotIntent(undefined, world())).toEqual(expectedIdle);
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
    lastLandingAtMs: null,
    reconnectExpiresAtMs: null,
    eliminationReason: null,
    lastInputSequence: 0,
    survivalMs: 0,
    ...overrides,
  };
}

function world(overrides: Partial<WorldSnapshot> = {}): WorldSnapshot {
  return {
    tick: 0,
    groundHeight: 1,
    groundRiseSpeed: 0,
    platforms: [],
    stateHash: "state",
    ...overrides,
  };
}

function platform(overrides: Partial<WorldSnapshot["platforms"][number]> = {}): WorldSnapshot["platforms"][number] {
  return {
    id: "platform-1",
    height: 4,
    centerX: 0.5,
    halfWidth: 0.18,
    kind: "rooftop",
    variant: "default",
    ...overrides,
  };
}
