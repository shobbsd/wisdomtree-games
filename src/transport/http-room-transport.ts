import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { SessionManager } from "../core/session-manager.js";
import type { PlayerInput, PlayerRunStatus, SessionSnapshot } from "../types.js";

interface HttpRoomTransportOptions {
  sessions: SessionManager;
  host?: string;
  port?: number;
  authTokenSecret?: string;
  authTokenTtlMs?: number;
  now?: () => number;
}

interface HttpRoomTransportStartOptions {
  host?: string;
  port?: number;
}

interface HttpRoomTransportStartResult {
  host: string;
  port: number;
  url: string;
}

type JsonRecord = Record<string, unknown>;

let roomCounter = 0;

export class HttpRoomTransport {
  private readonly sessions: SessionManager;

  private host: string;

  private port: number;

  private readonly authTokenSecret: string | null;

  private readonly authTokenTtlMs: number;

  private server: Server | null = null;

  private currentBaseUrl: string | null = null;

  constructor(options: HttpRoomTransportOptions) {
    this.sessions = options.sessions;
    this.host = options.host ?? "127.0.0.1";
    this.port = options.port ?? 0;
    this.authTokenSecret = options.authTokenSecret ?? null;
    this.authTokenTtlMs = options.authTokenTtlMs ?? 60 * 60 * 1000;
  }

  baseUrl(): string {
    if (!this.currentBaseUrl) {
      throw new Error("HttpRoomTransport has not started");
    }

    return this.currentBaseUrl;
  }

  async start(options: HttpRoomTransportStartOptions = {}): Promise<HttpRoomTransportStartResult> {
    if (this.server) {
      const address = this.server.address() as AddressInfo;
      return {
        host: this.host,
        port: address.port,
        url: this.baseUrl(),
      };
    }

    const host = options.host ?? this.host;
    const port = options.port ?? this.port;
    const server = createServer((request, response) => {
      void this.handleRequest(request, response);
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const cleanup = (): void => {
          server.off("error", onError);
          server.off("listening", onListening);
        };
        const onError = (error: Error): void => {
          cleanup();
          reject(error);
        };
        const onListening = (): void => {
          cleanup();
          resolve();
        };

        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port, host);
      });
    } catch (error) {
      this.server = null;
      this.currentBaseUrl = null;
      throw error;
    }

    this.server = server;
    const address = server.address() as AddressInfo;
    this.host = host;
    this.port = address.port;
    this.currentBaseUrl = `http://${host}:${address.port}`;
    return {
      host,
      port: address.port,
      url: this.currentBaseUrl,
    };
  }

  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }

    const server = this.server;
    this.server = null;
    this.currentBaseUrl = null;

    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  }

  private async handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
    response.setHeader("access-control-allow-headers", "authorization,content-type");

    if (request.method === "OPTIONS") {
      response.statusCode = 204;
      response.end();
      return;
    }

    const url = new URL(request.url ?? "/", this.currentBaseUrl ?? "http://127.0.0.1");

    try {
      if (request.method === "GET" && url.pathname === "/health") {
        respondJson(response, 200, { ok: true });
        return;
      }

      if (request.method === "POST" && url.pathname === "/v1/rooms") {
        await this.createRoom(request, response);
        return;
      }

      const route = matchRoomRoute(url.pathname);

      if (!route) {
        respondJson(response, 404, { error: "not_found", message: "Route not found" });
        return;
      }

      if (request.method === "POST" && route.action === "players") {
        await this.joinPlayer(route.roomId, request, response);
        return;
      }

      if (request.method === "POST" && route.action === "input") {
        await this.submitInput(route.roomId, request, response);
        return;
      }

      if (request.method === "POST" && route.action === "run-state") {
        await this.reportRunState(route.roomId, request, response);
        return;
      }

      if (request.method === "POST" && route.action === "advance") {
        await this.advanceRoom(route.roomId, request, response);
        return;
      }

      if (request.method === "POST" && route.action === "complete") {
        await this.completeRoom(route.roomId, request, response);
        return;
      }

      if (request.method === "GET" && route.action === "flow-state") {
        this.respondFlowState(route.roomId, response);
        return;
      }

      respondJson(response, 405, { error: "method_not_allowed", message: "Method not allowed" });
    } catch (error) {
      respondKnownError(response, error);
    }
  }

  private async createRoom(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readJsonBody(request);
    const roomId = stringField(body, "roomId") ?? stringField(body, "sessionId") ?? createRoomId();
    const nowMs = numberField(body, "nowMs") ?? Date.now();

    this.sessions.createRoom({ sessionId: roomId, nowMs });

    respondJson(response, 201, {
      roomId,
      sessionId: roomId,
      sync: syncAnchor(this.sessions.getSnapshot(roomId)),
    });
  }

  private async joinPlayer(roomId: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readJsonBody(request);
    const playerId = stringField(body, "playerId") ?? createPlayerId();
    const nowMs = numberField(body, "nowMs") ?? Date.now();

    this.sessions.joinRoom(roomId, playerId, {
      nowMs,
      spawnHeight: numberField(body, "spawnHeight"),
      spawnX: numberField(body, "spawnX"),
    });

    const snapshot = this.sessions.getSnapshot(roomId);

    respondJson(response, 201, {
      roomId,
      playerId,
      ...this.buildAuthTokenFields(roomId, playerId, nowMs),
      snapshot,
      flowState: this.sessions.getRoomFlowState(roomId),
      sync: syncAnchor(snapshot),
    });
  }

  private async submitInput(roomId: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readJsonBody(request);
    const playerId = requiredStringField(body, "playerId");
    const sequence = requiredNumberField(body, "sequence");
    const input: PlayerInput = {
      sequence,
      thrust: optionalNumberField(body, "thrust") ?? 0,
      horizontal: optionalNumberField(body, "horizontal"),
      jumpPressed: optionalBooleanField(body, "jumpPressed"),
    };
    const result = this.sessions.submitInput(roomId, playerId, input);

    if (!result.accepted) {
      respondJson(response, statusForRejectedInput(result.reason), {
        error: result.reason,
        input: result,
      });
      return;
    }

    const snapshot = this.sessions.getSnapshot(roomId);

    respondJson(response, 200, {
      roomId,
      playerId,
      input: result,
      flowState: this.sessions.getRoomFlowState(roomId),
      sync: syncAnchor(snapshot),
    });
  }

  private async reportRunState(roomId: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readJsonBody(request);
    const playerId = requiredStringField(body, "playerId");
    const status = requiredRunStatusField(body, "status");
    const currentScore = requiredNumberField(body, "currentScore");
    const sequence = requiredNumberField(body, "sequence");
    const nowMs = numberField(body, "nowMs") ?? Date.now();
    const result = this.sessions.reportRunState(roomId, playerId, {
      status,
      currentScore,
      sequence,
      nowMs,
      displayName: stringField(body, "displayName") ?? undefined,
      runStartedAtMs: numberField(body, "runStartedAtMs") ?? undefined,
      runEndedAtMs: numberField(body, "runEndedAtMs") ?? undefined,
    });

    if (!result.accepted) {
      respondJson(response, result.reason === "missing_player" ? 404 : 409, {
        error: result.reason,
        runState: result,
      });
      return;
    }

    respondJson(response, 200, {
      roomId,
      playerId,
      runState: result,
      flowState: this.sessions.getRoomFlowState(roomId),
    });
  }

  private async advanceRoom(roomId: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readJsonBody(request);
    const deltaMs = numberField(body, "deltaMs") ?? 16;

    this.sessions.advanceRoom(roomId, deltaMs);

    const snapshot = this.sessions.getSnapshot(roomId);

    respondJson(response, 200, {
      roomId,
      flowState: this.sessions.getRoomFlowState(roomId),
      sync: syncAnchor(snapshot),
    });
  }

  private async completeRoom(roomId: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readJsonBody(request);
    const result = this.sessions.completeRoom(roomId, {
      recordedAt: numberField(body, "recordedAt") ?? Date.now(),
    });

    respondJson(response, 200, {
      roomId,
      result,
      sync: {
        serverTimeMs: Date.now(),
      },
    });
  }

  private respondFlowState(roomId: string, response: ServerResponse): void {
    const snapshot = this.sessions.getSnapshot(roomId);

    respondJson(response, 200, {
      ...this.sessions.getRoomFlowState(roomId),
      sync: syncAnchor(snapshot),
    });
  }

  private buildAuthTokenFields(roomId: string, playerId: string, nowMs: number): JsonRecord {
    if (!this.authTokenSecret) {
      return {};
    }

    const expiresAtMs = nowMs + this.authTokenTtlMs;
    const payload = {
      v: 1,
      sid: roomId,
      pid: playerId,
      exp: expiresAtMs,
    };
    const payloadSegment = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const signatureSegment = createHmac("sha256", this.authTokenSecret)
      .update(payloadSegment)
      .digest("base64url");

    return {
      authToken: `${payloadSegment}.${signatureSegment}`,
      authTokenExpiresAtMs: expiresAtMs,
    };
  }
}

function matchRoomRoute(pathname: string): { roomId: string; action: string } | null {
  const match = /^\/v1\/rooms\/([^/]+)\/([^/]+)$/.exec(pathname);

  if (!match) {
    return null;
  }

  return {
    roomId: decodeURIComponent(match[1]),
    action: decodeURIComponent(match[2]),
  };
}

async function readJsonBody(request: IncomingMessage): Promise<JsonRecord> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) {
    return {};
  }

  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return isJsonRecord(body) ? body : {};
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON");
  }
}

function syncAnchor(snapshot: SessionSnapshot): JsonRecord {
  return {
    serverTimeMs: Date.now(),
    tick: snapshot.world.tick,
    stateHash: snapshot.world.stateHash,
  };
}

function respondJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.end(JSON.stringify(body));
}

function respondKnownError(response: ServerResponse, error: unknown): void {
  if (error instanceof HttpError) {
    respondJson(response, error.statusCode, { error: error.code, message: error.message });
    return;
  }

  if (error instanceof Error) {
    if (/Session .* not found/.test(error.message)) {
      respondJson(response, 404, { error: "not_found", message: error.message });
      return;
    }

    if (/already (exists|joined)/.test(error.message)) {
      respondJson(response, 409, { error: "conflict", message: error.message });
      return;
    }

    if (/not in session/.test(error.message)) {
      respondJson(response, 404, { error: "not_found", message: error.message });
      return;
    }
  }

  respondJson(response, 500, { error: "internal_error", message: "Internal server error" });
}

function stringField(body: JsonRecord, key: string): string | undefined {
  const value = body[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function requiredStringField(body: JsonRecord, key: string): string {
  const value = stringField(body, key);

  if (!value) {
    throw new HttpError(400, "invalid_request", `${key} is required`);
  }

  return value;
}

function numberField(body: JsonRecord, key: string): number | undefined {
  const value = body[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function requiredNumberField(body: JsonRecord, key: string): number {
  const value = numberField(body, key);

  if (value === undefined) {
    throw new HttpError(400, "invalid_request", `${key} is required`);
  }

  return value;
}

function requiredRunStatusField(body: JsonRecord, key: string): PlayerRunStatus {
  const value = requiredStringField(body, key);
  if (value === "idle" || value === "running" || value === "dead" || value === "disconnected") {
    return value;
  }

  throw new HttpError(400, "invalid_request", `${key} must be idle, running, dead, or disconnected`);
}

function optionalNumberField(body: JsonRecord, key: string): number | undefined {
  if (!Object.hasOwn(body, key)) {
    return undefined;
  }

  const value = numberField(body, key);

  if (value === undefined) {
    throw new HttpError(400, "invalid_request", `${key} must be a finite number`);
  }

  return value;
}

function optionalBooleanField(body: JsonRecord, key: string): boolean | undefined {
  if (!Object.hasOwn(body, key)) {
    return undefined;
  }

  const value = body[key];

  if (typeof value !== "boolean") {
    throw new HttpError(400, "invalid_request", `${key} must be a boolean`);
  }

  return value;
}

function statusForRejectedInput(reason: string): number {
  if (reason === "missing_player") {
    return 404;
  }

  if (reason.startsWith("invalid_")) {
    return 400;
  }

  return 409;
}

function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createRoomId(): string {
  roomCounter += 1;
  return `room-${Date.now()}-${roomCounter}`;
}

function createPlayerId(): string {
  roomCounter += 1;
  return `player-${Date.now()}-${roomCounter}`;
}

class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
