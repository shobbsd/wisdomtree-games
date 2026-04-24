import { describe, expect, it } from "vitest";

import { MultiplayerSession } from "../src/core/multiplayer-session";

describe("MultiplayerSession", () => {
  it("advances rising ground deterministically and eliminates grounded players", () => {
    const session = new MultiplayerSession({
      sessionId: "room-1",
      groundStartSpeed: 1,
      groundAccelerationPerSecond: 0.5,
      groundMaxSpeed: 5,
    });

    session.joinPlayer("safe", { spawnHeight: 5, nowMs: 0 });
    session.joinPlayer("elim", { spawnHeight: 1.4, nowMs: 0 });

    session.submitInput("safe", { sequence: 1, thrust: 0 });
    session.submitInput("elim", { sequence: 1, thrust: 0 });

    session.tick(1000);

    const snapshot = session.getSnapshot();
    const safePlayer = snapshot.players.find((player) => player.playerId === "safe");
    const elimPlayer = snapshot.players.find((player) => player.playerId === "elim");

    expect(snapshot.world.groundRiseSpeed).toBeCloseTo(1.5, 5);
    expect(snapshot.world.groundHeight).toBeCloseTo(1.5, 5);
    expect(safePlayer?.isEliminated).toBe(false);
    expect(elimPlayer?.isEliminated).toBe(true);
  });

  it("accepts only strictly contiguous input sequences", () => {
    const session = new MultiplayerSession({ sessionId: "room-2" });

    session.joinPlayer("player-1", { nowMs: 0 });

    expect(session.submitInput("player-1", { sequence: 1, thrust: 0.1 })).toEqual({
      accepted: true,
    });

    expect(session.submitInput("player-1", { sequence: 1, thrust: 0.4 })).toEqual({
      accepted: false,
      reason: "stale",
    });

    expect(session.submitInput("player-1", { sequence: 3, thrust: 0.2 })).toEqual({
      accepted: false,
      reason: "out_of_order",
    });

    expect(session.submitInput("player-1", { sequence: 2, thrust: -0.2 })).toEqual({
      accepted: true,
    });
  });

  it("supports reconnect tokens within grace period only", () => {
    const session = new MultiplayerSession({
      sessionId: "room-3",
      reconnectGraceMs: 3_000,
    });

    session.joinPlayer("player-1", { nowMs: 0 });

    const disconnect = session.disconnectPlayer("player-1", 1_000);
    const reconnect = session.reconnectPlayer(disconnect.resumeToken, 2_000);

    expect(reconnect.connected).toBe(true);

    const disconnectAgain = session.disconnectPlayer("player-1", 4_000);
    const lateReconnect = session.reconnectPlayer(disconnectAgain.resumeToken, 7_100);

    expect(lateReconnect.connected).toBe(false);
    expect(lateReconnect.reason).toBe("token_expired");
  });

  it("reflects horizontal steering in platformer snapshots", () => {
    const session = new MultiplayerSession({
      sessionId: "room-4",
      groundStartSpeed: 0,
      groundAccelerationPerSecond: 0,
    });

    session.joinPlayer("player-1", { nowMs: 0, spawnHeight: 5, spawnX: 0.5 });

    expect(session.submitInput("player-1", { sequence: 1, thrust: 0, horizontal: 0.75 })).toEqual({
      accepted: true,
    });

    session.tick(250);

    const player = session.getSnapshot().players[0];

    expect(player.x).toBeGreaterThan(0.5);
    expect(player.horizontalVelocity).toBeGreaterThan(0);
    expect(player.horizontalIntent).toBe(0.75);
    expect(player.grounded).toBe(false);
    expect(player.verticalMotion).toBe("falling");
  });

  it("rejects invalid horizontal input without consuming the sequence", () => {
    const session = new MultiplayerSession({ sessionId: "room-5" });

    session.joinPlayer("player-1", { nowMs: 0 });

    expect(session.submitInput("player-1", { sequence: 1, thrust: 0, horizontal: 1.5 })).toEqual({
      accepted: false,
      reason: "invalid_horizontal",
    });

    expect(session.submitInput("player-1", { sequence: 1, thrust: 0, horizontal: 0.5 })).toEqual({
      accepted: true,
    });

    expect(session.getSnapshot().players[0]?.lastInputSequence).toBe(1);
  });

  it("auto-bounces from a platform while falling in platformer mode", () => {
    const session = new MultiplayerSession({
      sessionId: "room-6",
      groundStartSpeed: 0,
      groundAccelerationPerSecond: 0,
    });

    const platform = session.getSnapshot().world.platforms[0];

    session.joinPlayer("player-1", {
      nowMs: 0,
      spawnHeight: platform.height + 0.02,
      spawnX: platform.centerX,
    });

    expect(session.submitInput("player-1", { sequence: 1, thrust: 0, jumpPressed: true })).toEqual({
      accepted: true,
    });

    session.tick(250);

    const player = session.getSnapshot().players[0];

    expect(player.velocity).toBeGreaterThan(0);
    expect(player.height).toBeGreaterThan(platform.height);
    expect(player.lastPlatformId).toBe(platform.id);
    expect(player.lastBounceAtMs).toBe(250);
    expect(player.verticalMotion).toBe("jumping");
  });

  it("expires disconnected players using session time before ground elimination", () => {
    const session = new MultiplayerSession({
      sessionId: "room-7",
      reconnectGraceMs: 500,
      groundStartSpeed: 10,
      groundAccelerationPerSecond: 0,
    });

    session.joinPlayer("player-1", { nowMs: 1_000, spawnHeight: 1 });
    session.disconnectPlayer("player-1", 1_000);

    session.tick(600);

    const player = session.getSnapshot().players[0];

    expect(player.isEliminated).toBe(true);
    expect(player.connected).toBe(false);
    expect(player.eliminationReason).toBe("disconnected");
    expect(player.grounded).toBe(false);
  });

  it("hashes future-simulation-relevant thrust and platforming mode", () => {
    const thrustNeutral = new MultiplayerSession({ sessionId: "room-8" });
    const thrustPositive = new MultiplayerSession({ sessionId: "room-8" });
    const legacyMode = new MultiplayerSession({ sessionId: "room-8" });
    const platformerMode = new MultiplayerSession({ sessionId: "room-8" });

    thrustNeutral.joinPlayer("player-1", { nowMs: 0 });
    thrustPositive.joinPlayer("player-1", { nowMs: 0 });
    legacyMode.joinPlayer("player-1", { nowMs: 0 });
    platformerMode.joinPlayer("player-1", { nowMs: 0 });

    thrustNeutral.submitInput("player-1", { sequence: 1, thrust: 0 });
    thrustPositive.submitInput("player-1", { sequence: 1, thrust: 1 });
    legacyMode.submitInput("player-1", { sequence: 1, thrust: 0 });
    platformerMode.submitInput("player-1", { sequence: 1, thrust: 0, horizontal: 0 });

    expect(thrustNeutral.getSnapshot().world.stateHash).not.toBe(thrustPositive.getSnapshot().world.stateHash);
    expect(legacyMode.getSnapshot().world.stateHash).not.toBe(platformerMode.getSnapshot().world.stateHash);
  });

  it("keeps state hashes deterministic across absolute disconnect times", () => {
    const earlyClock = new MultiplayerSession({ sessionId: "room-9", reconnectGraceMs: 500 });
    const lateClock = new MultiplayerSession({ sessionId: "room-9", reconnectGraceMs: 500 });

    earlyClock.joinPlayer("player-1", { nowMs: 0 });
    lateClock.joinPlayer("player-1", { nowMs: 10_000 });

    earlyClock.disconnectPlayer("player-1", 1_000);
    lateClock.disconnectPlayer("player-1", 11_000);

    const earlySnapshot = earlyClock.getSnapshot();
    const lateSnapshot = lateClock.getSnapshot();

    expect(earlySnapshot.players[0]?.reconnectExpiresAtMs).not.toBe(lateSnapshot.players[0]?.reconnectExpiresAtMs);
    expect(earlySnapshot.world.stateHash).toBe(lateSnapshot.world.stateHash);

    earlyClock.tick(501);
    lateClock.tick(501);

    expect(earlyClock.getSnapshot().players[0]?.eliminationReason).toBe("disconnected");
    expect(lateClock.getSnapshot().players[0]?.eliminationReason).toBe("disconnected");
  });
});
