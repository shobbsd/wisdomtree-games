import { afterEach, describe, expect, it } from "vitest";

import { createBaselineRuntime, HttpRoomTransport } from "../src/index";

describe("HttpRoomTransport", () => {
  let transport: HttpRoomTransport | null = null;

  afterEach(async () => {
    await transport?.stop();
    transport = null;
  });

  it("creates a room, joins a spawned player, accepts platformer input, advances, and exposes flow state", async () => {
    const runtime = createBaselineRuntime();
    transport = new HttpRoomTransport({ sessions: runtime.sessions });
    await transport.start();

    const created = await postJson(`${transport.baseUrl}/v1/rooms`, {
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

    const joined = await postJson(`${transport.baseUrl}/v1/rooms/room-http/players`, {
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

    const input = await postJson(`${transport.baseUrl}/v1/rooms/room-http/input`, {
      playerId: "player-a",
      sequence: 1,
      thrust: 0,
      horizontal: 1,
      jumpPressed: true,
      sync: { clientTick: 0 },
    });

    expect(input.status).toBe(200);
    expect(input.body.input).toEqual({ accepted: true });

    const advanced = await postJson(`${transport.baseUrl}/v1/rooms/room-http/advance`, {
      deltaMs: 250,
      sync: { clientTick: 0 },
    });

    expect(advanced.status).toBe(200);
    expect(advanced.body.sync.tick).toBe(1);

    const flowStateResponse = await fetch(`${transport.baseUrl}/v1/rooms/room-http/flow-state`);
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
    transport = new HttpRoomTransport({ sessions: runtime.sessions });
    await transport.start();

    const response = await postJson(`${transport.baseUrl}/v1/rooms/missing/input`, {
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
});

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
