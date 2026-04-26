import { describe, expect, it } from "vitest";

import { SessionManager } from "../src/core/session-manager";
import { LeaderboardService } from "../src/leaderboard/leaderboard-service";
import { InMemoryEventSink } from "../src/telemetry/event-sink";

function createSessions(): { sessions: SessionManager; events: InMemoryEventSink } {
  const events = new InMemoryEventSink();
  const leaderboard = new LeaderboardService({ eventSink: events });
  return { sessions: new SessionManager({ eventSink: events, leaderboard }), events };
}

describe("independent lobby run state", () => {
  it("tracks current and best height score per player without requiring a shared round", () => {
    const { sessions, events } = createSessions();
    sessions.createRoom({ sessionId: "room-runs", nowMs: 100 });
    sessions.joinRoom("room-runs", "alpha", { nowMs: 110 });
    sessions.joinRoom("room-runs", "beta", { nowMs: 120 });

    sessions.reportRunState("room-runs", "alpha", {
      status: "running",
      currentScore: 0,
      sequence: 1,
      nowMs: 130,
      runStartedAtMs: 130,
    });
    sessions.reportRunState("room-runs", "beta", {
      status: "running",
      currentScore: 0,
      sequence: 1,
      nowMs: 140,
      runStartedAtMs: 140,
    });
    sessions.reportRunState("room-runs", "alpha", {
      status: "running",
      currentScore: 42,
      sequence: 2,
      nowMs: 200,
    });
    sessions.reportRunState("room-runs", "beta", {
      status: "running",
      currentScore: 57,
      sequence: 2,
      nowMs: 210,
    });
    sessions.reportRunState("room-runs", "alpha", {
      status: "running",
      currentScore: 39,
      sequence: 3,
      nowMs: 220,
    });

    const state = sessions.getRoomFlowState("room-runs");
    expect(state.phase).toBe("lobby");
    expect(state.lobbyLeaderboard.entries.map((entry) => entry.playerId)).toEqual(["beta", "alpha"]);
    expect(state.lobbyLeaderboard.entries[0]).toMatchObject({
      playerId: "beta",
      rank: 1,
      status: "running",
      currentScore: 57,
      bestScore: 57,
    });
    expect(state.lobbyLeaderboard.entries[1]).toMatchObject({
      playerId: "alpha",
      rank: 2,
      status: "running",
      currentScore: 42,
      bestScore: 42,
    });

    expect(events.list({ type: "session.run_state.updated" })).toHaveLength(5);
    expect(events.list({ type: "session.leaderboard.updated" }).at(-1)?.payload).toMatchObject({
      sessionId: "room-runs",
      reason: "run_state_updated",
    });
  });

  it("resets current score on restart but preserves best score", () => {
    const { sessions } = createSessions();
    sessions.createRoom({ sessionId: "room-restart", nowMs: 0 });
    sessions.joinRoom("room-restart", "alpha", { nowMs: 10 });

    sessions.reportRunState("room-restart", "alpha", {
      status: "running",
      currentScore: 88,
      sequence: 1,
      nowMs: 100,
      runStartedAtMs: 100,
    });
    sessions.reportRunState("room-restart", "alpha", {
      status: "dead",
      currentScore: 88,
      sequence: 2,
      nowMs: 300,
      runEndedAtMs: 300,
    });
    sessions.reportRunState("room-restart", "alpha", {
      status: "running",
      currentScore: 0,
      sequence: 3,
      nowMs: 500,
      runStartedAtMs: 500,
    });

    expect(sessions.getRoomFlowState("room-restart").lobbyLeaderboard.entries[0]).toMatchObject({
      playerId: "alpha",
      status: "running",
      currentScore: 0,
      bestScore: 88,
      runStartedAtMs: 500,
      runEndedAtMs: null,
    });
  });

  it("ignores out-of-order run updates", () => {
    const { sessions } = createSessions();
    sessions.createRoom({ sessionId: "room-order", nowMs: 0 });
    sessions.joinRoom("room-order", "alpha", { nowMs: 10 });

    const accepted = sessions.reportRunState("room-order", "alpha", {
      status: "running",
      currentScore: 30,
      sequence: 2,
      nowMs: 100,
      runStartedAtMs: 100,
    });
    const rejected = sessions.reportRunState("room-order", "alpha", {
      status: "running",
      currentScore: 60,
      sequence: 1,
      nowMs: 110,
    });

    expect(accepted).toEqual({ accepted: true });
    expect(rejected).toEqual({ accepted: false, reason: "out_of_order" });
    expect(sessions.getRoomFlowState("room-order").lobbyLeaderboard.entries[0]).toMatchObject({
      currentScore: 30,
      bestScore: 30,
    });
  });
});
