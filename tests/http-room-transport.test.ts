import { afterEach, describe, expect, it } from "vitest";

import { createBaselineRuntime, HttpRoomTransport } from "../src/index";

describe("HttpRoomTransport", () => {
  const transports: HttpRoomTransport[] = [];

  afterEach(async () => {
    await Promise.all(transports.splice(0).map((transport) => transport.stop()));
  });

  it("creates a room, joins a spawned player, accepts platformer input, advances, and exposes flow state", async () => {
    const runtime = createBaselineRuntime();
    const transport = track(new HttpRoomTransport({ sessions: runtime.sessions }));
    await transport.start();

    const created = await postJson(`${transport.baseUrl()}/v1/rooms`, {
      roomId: "room-http",
      nowMs: 100,
      sync: { clientTimeMs: 100 },
    });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      roomId: "room-http",
      sync: {
        tick: 0,
      },
    });

    const joined = await postJson(`${transport.baseUrl()}/v1/rooms/room-http/players`, {
      playerId: "player-a",
      spawnHeight: 4,
      spawnX: 0.25,
      nowMs: 125,
    });

    expect(joined.status).toBe(201);
    expect(joined.body.snapshot.players[0]).toMatchObject({
      playerId: "player-a",
      x: 0.25,
      height: 4,
    });

    const input = await postJson(`${transport.baseUrl()}/v1/rooms/room-http/input`, {
      playerId: "player-a",
      sequence: 1,
      thrust: 0,
      horizontal: 1,
      jumpPressed: true,
      sync: { clientTick: 0 },
    });

    expect(input.status).toBe(200);
    expect(input.body.input).toEqual({ accepted: true });

    const advanced = await postJson(`${transport.baseUrl()}/v1/rooms/room-http/advance`, {
      deltaMs: 250,
      sync: { clientTick: 0 },
    });

    expect(advanced.status).toBe(200);
    expect(advanced.body.sync.tick).toBe(1);

    const flowStateResponse = await fetch(`${transport.baseUrl()}/v1/rooms/room-http/flow-state`);
    const flowState = await flowStateResponse.json();

    expect(flowStateResponse.status).toBe(200);
    expect(flowState.phase).toBe("in_round");
    expect(flowState.world.platforms[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        centerX: expect.any(Number),
        height: expect.any(Number),
      }),
    );
    expect(flowState.players[0]).toEqual(
      expect.objectContaining({
        playerId: "player-a",
        x: expect.any(Number),
        horizontalIntent: 1,
      }),
    );
    expect(flowState.hud.byPlayerId["player-a"]).toEqual(
      expect.objectContaining({
        rank: 1,
        height: expect.any(Number),
        playersLeft: 1,
      }),
    );
    expect(flowState.sync).toMatchObject({
      tick: 1,
      stateHash: expect.any(String),
    });
  });

  it("returns JSON errors for known room failures", async () => {
    const runtime = createBaselineRuntime();
    const transport = track(new HttpRoomTransport({ sessions: runtime.sessions }));
    await transport.start();

    const response = await postJson(`${transport.baseUrl()}/v1/rooms/missing/input`, {
      playerId: "player-a",
      sequence: 1,
      thrust: 0,
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: "not_found",
      message: "Session missing not found",
    });
  });

  it.each([
    ["horizontal", { horizontal: "1" }],
    ["jumpPressed", { jumpPressed: "true" }],
    ["thrust", { thrust: "bad" }],
  ])("rejects malformed optional %s input without consuming the sequence", async (_field, malformedField) => {
    const runtime = createBaselineRuntime();
    const transport = track(new HttpRoomTransport({ sessions: runtime.sessions }));
    await transport.start();
    await createRoomWithPlayer(transport.baseUrl());

    const malformed = await postJson(`${transport.baseUrl()}/v1/rooms/room-http-validated/input`, {
      playerId: "player-a",
      sequence: 1,
      thrust: 0,
      ...malformedField,
    });

    expect(malformed.status).toBe(400);
    expect(malformed.body.error).toBe("invalid_request");

    const retry = await postJson(`${transport.baseUrl()}/v1/rooms/room-http-validated/input`, {
      playerId: "player-a",
      sequence: 1,
      thrust: 0,
      horizontal: 0,
      jumpPressed: false,
    });

    expect(retry.status).toBe(200);
    expect(retry.body.input).toEqual({ accepted: true });
  });

  it("returns 404 for input from an unknown player in an existing room", async () => {
    const runtime = createBaselineRuntime();
    const transport = track(new HttpRoomTransport({ sessions: runtime.sessions }));
    await transport.start();

    await postJson(`${transport.baseUrl()}/v1/rooms`, {
      roomId: "room-http-unknown-player",
      nowMs: 100,
    });

    const response = await postJson(`${transport.baseUrl()}/v1/rooms/room-http-unknown-player/input`, {
      playerId: "missing-player",
      sequence: 1,
      thrust: 0,
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: "missing_player",
      input: {
        accepted: false,
        reason: "missing_player",
      },
    });
  });

  it("accepts run-state updates and exposes live lobby leaderboard scores", async () => {
    const runtime = createBaselineRuntime();
    const transport = track(new HttpRoomTransport({ sessions: runtime.sessions }));
    await transport.start();
    const baseUrl = transport.baseUrl();
    await createRoomWithPlayer(baseUrl);

    const started = await postJson(`${baseUrl}/v1/rooms/room-http-validated/run-state`, {
      playerId: "player-a",
      status: "running",
      currentScore: 0,
      sequence: 1,
      nowMs: 200,
      runStartedAtMs: 200,
    });
    const scored = await postJson(`${baseUrl}/v1/rooms/room-http-validated/run-state`, {
      playerId: "player-a",
      status: "running",
      currentScore: 73,
      sequence: 2,
      nowMs: 250,
    });
    const flowStateResponse = await fetch(`${baseUrl}/v1/rooms/room-http-validated/flow-state`);
    const flowState = await flowStateResponse.json();

    expect(started.status).toBe(200);
    expect(scored.status).toBe(200);
    expect(scored.body.runState).toEqual({ accepted: true });
    expect(flowState.lobbyLeaderboard.entries[0]).toMatchObject({
      playerId: "player-a",
      status: "running",
      currentScore: 73,
      bestScore: 73,
    });
  });

  it.each([
    ["status", { status: "flying" }],
    ["currentScore", { currentScore: "100" }],
    ["sequence", { sequence: "2" }],
  ])("rejects malformed run-state %s", async (_field, malformedField) => {
    const runtime = createBaselineRuntime();
    const transport = track(new HttpRoomTransport({ sessions: runtime.sessions }));
    await transport.start();
    const baseUrl = transport.baseUrl();
    await createRoomWithPlayer(baseUrl);

    const response = await postJson(`${baseUrl}/v1/rooms/room-http-validated/run-state`, {
      playerId: "player-a",
      status: "running",
      currentScore: 12,
      sequence: 1,
      nowMs: 200,
      ...malformedField,
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("invalid_request");
  });

  it("clears failed listen state so start can be retried after the port is released", async () => {
    const firstRuntime = createBaselineRuntime();
    const first = track(new HttpRoomTransport({ sessions: firstRuntime.sessions }));
    await first.start();
    const port = Number(new URL(first.baseUrl()).port);

    const secondRuntime = createBaselineRuntime();
    const second = track(new HttpRoomTransport({ sessions: secondRuntime.sessions, port }));

    await expect(second.start()).rejects.toMatchObject({ code: "EADDRINUSE" });
    await second.stop();
    await first.stop();

    await second.start();

    const health = await fetch(`${second.baseUrl()}/health`);
    expect(health.status).toBe(200);
  });

  function track(transport: HttpRoomTransport): HttpRoomTransport {
    transports.push(transport);
    return transport;
  }
});

async function createRoomWithPlayer(baseUrl: string): Promise<void> {
  await postJson(`${baseUrl}/v1/rooms`, {
    roomId: "room-http-validated",
    nowMs: 100,
  });
  await postJson(`${baseUrl}/v1/rooms/room-http-validated/players`, {
    playerId: "player-a",
    spawnHeight: 4,
    spawnX: 0.25,
    nowMs: 125,
  });
}

async function postJson(url: string, body: unknown): Promise<{ status: number; body: any }> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}
