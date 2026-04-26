# Independent Lobby Phaser Physics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the playable into a precision Phaser Arcade Physics platformer where each player has an independent run inside a shared lobby with live height scoring.

**Architecture:** The browser owns the local platformer run simulation with Phaser Arcade Physics. The server owns lobby membership, run status, score ingestion, best score tracking, and live leaderboard projection. Existing shared-world simulation remains available for older tests during the transition, but the browser playable stops using server ticks as the source of platformer movement.

**Tech Stack:** TypeScript, Vitest, Phaser Arcade Physics, existing Node HTTP room transport, existing `SessionManager`, existing `LeaderboardService`, in-app browser verification.

---

## File Structure

- Modify `src/types.ts`: add run status and live lobby leaderboard types.
- Modify `src/core/session-manager.ts`: add per-room independent run score state, score update ingestion, and browser flow-state projection fields.
- Create `tests/independent-lobby-run-state.test.ts`: unit tests for run start, score monotonicity, restart, best score, sorting, and disconnect projection.
- Modify `src/transport/http-room-transport.ts`: add `POST /v1/rooms/:roomId/run-state` and validation.
- Modify `tests/http-room-transport.test.ts`: add transport contract tests for valid and malformed run-state updates.
- Create `src/playable/phaser-run-config.ts`: named Arcade Physics tuning constants and reachability helper functions.
- Create `tests/phaser-run-config.test.ts`: tests that default jump physics can reach the first platform with margin.
- Modify `src/playable/browser-shell.ts`: replace the shared-world input/advance loop with local Phaser run simulation, score reporting, lobby polling, and leaderboard rendering.
- Modify `tests/wis483-browser-shell.test.ts`: update shell contract tests for local Phaser run hooks and `/run-state`.
- Create `docs/ux/evidence/WIS-529-independent-lobby-phaser-verification.md`: final manual verification notes.

## Task 1: Add Independent Run State To The Session Manager

**Files:**
- Modify: `src/types.ts`
- Modify: `src/core/session-manager.ts`
- Create: `tests/independent-lobby-run-state.test.ts`

- [ ] **Step 1: Write failing run-state tests**

Create `tests/independent-lobby-run-state.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the failing test**

Run: `npm test -- tests/independent-lobby-run-state.test.ts`

Expected: FAIL with TypeScript errors that `reportRunState` and `lobbyLeaderboard` do not exist.

- [ ] **Step 3: Add shared run-state types**

Modify `src/types.ts` by adding these exports after `MatchResultEntry`:

```ts
export type PlayerRunStatus = "idle" | "running" | "dead" | "disconnected";

export interface PlayerRunStateSnapshot {
  playerId: string;
  displayName: string;
  status: PlayerRunStatus;
  currentScore: number;
  bestScore: number;
  lastUpdateAtMs: number;
  runStartedAtMs: number | null;
  runEndedAtMs: number | null;
  sequence: number;
}

export interface LobbyLeaderboardEntry extends PlayerRunStateSnapshot {
  rank: number;
  placementToken: string;
}

export interface LobbyLeaderboardSnapshot {
  entries: LobbyLeaderboardEntry[];
  updatedAt: number;
}
```

- [ ] **Step 4: Add run-state state and methods to `SessionManager`**

Modify the import at the top of `src/core/session-manager.ts`:

```ts
import type {
  LobbyLeaderboardSnapshot,
  PlayerInput,
  PlayerRunStateSnapshot,
  PlayerRunStatus,
  PlayerSnapshot,
  SessionSnapshot,
  WorldSnapshot,
} from "../types.js";
```

Add these interfaces near the existing room option interfaces:

```ts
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
```

Add `runStateByPlayerId` to `ManagedRoom`:

```ts
  runStateByPlayerId: Map<string, PlayerRunStateSnapshot>;
```

Initialize it in `createRoom()`:

```ts
      runStateByPlayerId: new Map(),
```

In `joinRoom()`, after `room.preMatch.readyByPlayerId.set(playerId, false);`, add:

```ts
    room.runStateByPlayerId.set(playerId, {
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
```

Add this public method before `advanceRoom()`:

```ts
  reportRunState(sessionId: string, playerId: string, input: ReportRunStateInput): ReportRunStateResult {
    const room = this.requireRoom(sessionId);
    const existing = room.runStateByPlayerId.get(playerId);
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

    room.runStateByPlayerId.set(playerId, next);
    room.flowState = {
      ...room.flowState,
      phase: "lobby",
      revision: room.flowState.revision + 1,
      updatedAt: input.nowMs,
    } as RoomFlowState;

    this.eventSink.emit("session.run_state.updated", {
      sessionId,
      playerId,
      status: next.status,
      currentScore: next.currentScore,
      bestScore: next.bestScore,
      sequence: next.sequence,
      updatedAt: input.nowMs,
    });
    this.emitFlowStateUpdated(room, room.flowState, "run_state_updated");
    this.persistFlowState(room.flowState, "run_state_updated");

    return { accepted: true };
  }
```

Add this private helper near `buildRealtimeLeaderboardSnapshot()`:

```ts
  private buildLobbyLeaderboardSnapshot(room: ManagedRoom): LobbyLeaderboardSnapshot {
    const entries = [...room.runStateByPlayerId.values()]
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
      updatedAt: room.flowState.updatedAt,
    };
  }
```

Update `getRoomFlowState()` to return a lobby-aware shape by adding `lobbyLeaderboard: LobbyLeaderboardSnapshot` to its return type and returning it from `toBrowserRoomFlowState()`:

```ts
    const room = this.requireRoom(sessionId);
    return {
      ...toBrowserRoomFlowState(this.getSnapshot(sessionId), "lobby"),
      lobbyLeaderboard: this.buildLobbyLeaderboardSnapshot(room),
    };
```

Change `toBrowserRoomFlowState` to accept a phase override:

```ts
function toBrowserRoomFlowState(
  snapshot: SessionSnapshot,
  phaseOverride?: "lobby" | "in_round" | "results",
): {
  phase: "lobby" | "in_round" | "results";
  // keep existing fields
```

Use the override in the returned object:

```ts
  const phase = phaseOverride ?? (snapshot.players.length > 0 && playersLeft === 0 ? "results" : "in_round");
```

- [ ] **Step 5: Run the run-state test**

Run: `npm test -- tests/independent-lobby-run-state.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit Task 1**

```bash
git add src/types.ts src/core/session-manager.ts tests/independent-lobby-run-state.test.ts
git commit -m "feat: add independent lobby run state"
```

## Task 2: Add The Run-State HTTP Contract

**Files:**
- Modify: `src/transport/http-room-transport.ts`
- Modify: `tests/http-room-transport.test.ts`

- [ ] **Step 1: Add failing transport tests**

Append these tests inside the `describe("HttpRoomTransport", () => { ... })` block in `tests/http-room-transport.test.ts`:

```ts
  it("accepts run-state updates and exposes live lobby leaderboard scores", async () => {
    const runtime = createBaselineRuntime();
    const transport = track(new HttpRoomTransport({ sessions: runtime.sessions }));
    await transport.start();
    await createRoomWithPlayer(transport.baseUrl());

    const started = await postJson(`${transport.baseUrl()}/v1/rooms/room-http-validated/run-state`, {
      playerId: "player-a",
      status: "running",
      currentScore: 0,
      sequence: 1,
      nowMs: 200,
      runStartedAtMs: 200,
    });
    const scored = await postJson(`${transport.baseUrl()}/v1/rooms/room-http-validated/run-state`, {
      playerId: "player-a",
      status: "running",
      currentScore: 73,
      sequence: 2,
      nowMs: 250,
    });
    const flowStateResponse = await fetch(`${transport.baseUrl()}/v1/rooms/room-http-validated/flow-state`);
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
    await createRoomWithPlayer(transport.baseUrl());

    const response = await postJson(`${transport.baseUrl()}/v1/rooms/room-http-validated/run-state`, {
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
```

- [ ] **Step 2: Run the failing transport tests**

Run: `npm test -- tests/http-room-transport.test.ts`

Expected: FAIL because `/run-state` is not handled.

- [ ] **Step 3: Implement `/run-state` routing**

In `src/transport/http-room-transport.ts`, add `PlayerRunStatus` to the type import:

```ts
import type { PlayerInput, PlayerRunStatus, SessionSnapshot } from "../types.js";
```

In `handleRequest()`, before the `advance` route, add:

```ts
      if (request.method === "POST" && route.action === "run-state") {
        await this.reportRunState(route.roomId, request, response);
        return;
      }
```

Add this method after `submitInput()`:

```ts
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
```

Add this validator near the existing field helpers:

```ts
function requiredRunStatusField(body: JsonRecord, field: string): PlayerRunStatus {
  const value = requiredStringField(body, field);
  if (value === "idle" || value === "running" || value === "dead" || value === "disconnected") {
    return value;
  }
  throw new InvalidRequestError(`${field} must be idle, running, dead, or disconnected`);
}
```

- [ ] **Step 4: Run the transport tests**

Run: `npm test -- tests/http-room-transport.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/transport/http-room-transport.ts tests/http-room-transport.test.ts
git commit -m "feat: add run-state transport contract"
```

## Task 3: Add Phaser Run Tuning And Reachability Tests

**Files:**
- Create: `src/playable/phaser-run-config.ts`
- Create: `tests/phaser-run-config.test.ts`

- [ ] **Step 1: Write failing reachability tests**

Create `tests/phaser-run-config.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import {
  PHASER_RUN_CONFIG,
  computeMaxJumpRisePx,
  isFirstPlatformReachable,
} from "../src/playable/phaser-run-config";

describe("Phaser run physics tuning", () => {
  it("keeps the first platform reachable with margin", () => {
    expect(computeMaxJumpRisePx(PHASER_RUN_CONFIG)).toBeGreaterThanOrEqual(
      PHASER_RUN_CONFIG.firstPlatformGapPx + PHASER_RUN_CONFIG.firstPlatformReachMarginPx,
    );
    expect(isFirstPlatformReachable(PHASER_RUN_CONFIG)).toBe(true);
  });

  it("uses precision platformer tuning instead of auto-bounce tuning", () => {
    expect(PHASER_RUN_CONFIG.autoBounce).toBe(false);
    expect(PHASER_RUN_CONFIG.coyoteTimeMs).toBeGreaterThan(0);
    expect(PHASER_RUN_CONFIG.jumpBufferMs).toBeGreaterThan(0);
    expect(PHASER_RUN_CONFIG.arcadeFps).toBe(60);
  });
});
```

- [ ] **Step 2: Run the failing reachability tests**

Run: `npm test -- tests/phaser-run-config.test.ts`

Expected: FAIL because `src/playable/phaser-run-config.ts` does not exist.

- [ ] **Step 3: Add the Phaser run config**

Create `src/playable/phaser-run-config.ts`:

```ts
export interface PhaserRunConfig {
  worldWidthPx: number;
  worldHeightPx: number;
  arcadeFps: number;
  gravityY: number;
  jumpVelocityY: number;
  horizontalAccelerationX: number;
  horizontalDragX: number;
  maxVelocityX: number;
  maxFallVelocityY: number;
  playerWidthPx: number;
  playerHeightPx: number;
  platformWidthPx: number;
  platformHeightPx: number;
  firstPlatformGapPx: number;
  firstPlatformReachMarginPx: number;
  platformGapMinPx: number;
  platformGapMaxPx: number;
  coyoteTimeMs: number;
  jumpBufferMs: number;
  scoreReportCadenceMs: number;
  lobbyPollCadenceMs: number;
  autoBounce: false;
}

export const PHASER_RUN_CONFIG: PhaserRunConfig = {
  worldWidthPx: 720,
  worldHeightPx: 720,
  arcadeFps: 60,
  gravityY: 1750,
  jumpVelocityY: -760,
  horizontalAccelerationX: 2600,
  horizontalDragX: 2200,
  maxVelocityX: 330,
  maxFallVelocityY: 980,
  playerWidthPx: 34,
  playerHeightPx: 46,
  platformWidthPx: 150,
  platformHeightPx: 18,
  firstPlatformGapPx: 200,
  firstPlatformReachMarginPx: 36,
  platformGapMinPx: 170,
  platformGapMaxPx: 240,
  coyoteTimeMs: 90,
  jumpBufferMs: 110,
  scoreReportCadenceMs: 250,
  lobbyPollCadenceMs: 500,
  autoBounce: false,
};

export function computeMaxJumpRisePx(config: Pick<PhaserRunConfig, "jumpVelocityY" | "gravityY">): number {
  return (config.jumpVelocityY * config.jumpVelocityY) / (2 * config.gravityY);
}

export function isFirstPlatformReachable(
  config: Pick<PhaserRunConfig, "jumpVelocityY" | "gravityY" | "firstPlatformGapPx" | "firstPlatformReachMarginPx">,
): boolean {
  return computeMaxJumpRisePx(config) >= config.firstPlatformGapPx + config.firstPlatformReachMarginPx;
}
```

- [ ] **Step 4: Run the reachability tests**

Run: `npm test -- tests/phaser-run-config.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit Task 3**

```bash
git add src/playable/phaser-run-config.ts tests/phaser-run-config.test.ts
git commit -m "feat: add phaser run physics tuning"
```

## Task 4: Convert The Browser Playable To A Local Phaser Run

**Files:**
- Modify: `src/playable/browser-shell.ts`
- Modify: `tests/wis483-browser-shell.test.ts`

- [ ] **Step 1: Update browser shell tests for the new runtime contract**

In `tests/wis483-browser-shell.test.ts`, update the route list in `"embeds authoritative transport route strings and renderer helper names"`:

```ts
    for (const route of ["/v1/rooms", "/players", "/run-state", "/flow-state"]) {
      expect(html).toContain(route);
    }
    expect(html).not.toContain("/advance");
    expect(html).not.toContain("/complete");
```

Replace the helper list with:

```ts
    for (const helper of [
      "createPhaserRunSceneClass",
      "createPhaserGame",
      "reportRunState",
      "startLobbyPolling",
      "renderSnapshotToScene",
      "renderCityParallax",
      "renderRooftopPlatforms",
      "renderFloodwaterHazard",
      "renderLocalRunner",
      "renderLobbyLeaderboard",
      "drawCanvasFallbackFrame",
    ]) {
      expect(html).toContain(helper);
    }
```

In the config test, add:

```ts
    expect(html).toContain('"runPhysics"');
    expect(html).toContain('"scoreReportCadenceMs":250');
    expect(html).not.toContain('"botPlayerId"');
```

- [ ] **Step 2: Run the failing browser shell tests**

Run: `npm test -- tests/wis483-browser-shell.test.ts`

Expected: FAIL because the old shared-world helpers and routes are still embedded.

- [ ] **Step 3: Inline the Phaser run config**

In `src/playable/browser-shell.ts`, import the config:

```ts
import { PHASER_RUN_CONFIG } from "./phaser-run-config.js";
```

In `renderBrowserPlayableHtml()`, add `runPhysics` to `window.__BROWSER_PLAYABLE_CONFIG__`:

```ts
    runPhysics: PHASER_RUN_CONFIG,
```

Remove `botPlayerId` from the config object.

- [ ] **Step 4: Replace bootstrap and loop ownership**

In the inline script in `src/playable/browser-shell.ts`, replace the old `bootstrap()`, `startLoop()`, `runTick()`, `chooseBotIntent()`, and `shouldComplete()` path with:

```js
  async function bootstrap() {
    statusLine.textContent = "Creating lobby...";
    createPhaserGame();
    await postJson(config.transportBaseUrl + "/v1/rooms", { roomId: state.roomId, nowMs: Date.now() });
    await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/players", {
      playerId: state.humanPlayerId,
      spawnHeight: 0,
      spawnX: 0.5,
      nowMs: Date.now()
    });
    state.sequences[state.humanPlayerId] = 0;
    await reportRunState("running", 0, { runStartedAtMs: Date.now() });
    state.flowState = await getFlowState();
    statusLine.textContent = "Lobby live.";
    render();
    startLobbyPolling();
  }

  function startLobbyPolling() {
    state.running = true;
    state.loopHandle = window.setInterval(() => {
      if (!state.running) {
        return;
      }
      void getFlowState().then((flow) => {
        state.flowState = flow;
        render();
      }).catch((error) => {
        setError("lobby_poll_failed: " + getErrorMessage(error));
      });
    }, Number(config.runPhysics && config.runPhysics.lobbyPollCadenceMs) || 500);
  }

  async function reportRunState(status, currentScore, extra) {
    const sequence = (state.sequences[state.humanPlayerId] || 0) + 1;
    state.sequences[state.humanPlayerId] = sequence;
    const response = await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/run-state", {
      playerId: state.humanPlayerId,
      status,
      currentScore,
      sequence,
      nowMs: Date.now(),
      ...(extra || {})
    });
    if (response && response.flowState) {
      state.flowState = response.flowState;
    }
  }
```

- [ ] **Step 5: Replace the scene class with Arcade Physics local run hooks**

Rename `createPhaserCitySceneClass` to `createPhaserRunSceneClass`. Inside `create()`, initialize static platforms, a dynamic player body, and collision:

```js
      create() {
        const runConfig = config.runPhysics || {};
        this.cameras.main.setBackgroundColor("#9fc7d9");
        this.physics.world.setBounds(0, -20000, runConfig.worldWidthPx || 720, 20720);
        if (this.physics.world.setFPS) {
          this.physics.world.setFPS(runConfig.arcadeFps || 60);
        }
        this.physics.world.gravity.y = runConfig.gravityY || 1750;
        this.display.platformsGroup = this.physics.add.staticGroup();
        this.display.player = this.physics.add.rectangle(360, 640, runConfig.playerWidthPx || 34, runConfig.playerHeightPx || 46, 0xffc857);
        this.display.player.body.setCollideWorldBounds(true);
        this.display.player.body.setMaxVelocity(runConfig.maxVelocityX || 330, runConfig.maxFallVelocityY || 980);
        this.display.player.body.setDragX(runConfig.horizontalDragX || 2200);
        buildInitialRunPlatforms(this);
        this.physics.add.collider(this.display.player, this.display.platformsGroup, () => {
          this.localRun.grounded = true;
          this.localRun.lastGroundedAtMs = performance.now();
        });
        this.localRun = {
          startedAtMs: Date.now(),
          lastGroundedAtMs: Date.now(),
          lastJumpPressedAtMs: null,
          bestHeightPx: 0,
          lastReportedScore: -1,
          lastReportedAtMs: 0,
          dead: false
        };
        state.phaserScene = this;
        state.rendererReady = true;
        state.rendererMode = "phaser";
      }
```

Add these inline helpers in the script:

```js
  function buildInitialRunPlatforms(scene) {
    const runConfig = config.runPhysics || {};
    const startY = 660;
    const firstGap = Number(runConfig.firstPlatformGapPx) || 200;
    const minGap = Number(runConfig.platformGapMinPx) || 170;
    const maxGap = Number(runConfig.platformGapMaxPx) || 240;
    let y = startY;
    for (let index = 0; index < 80; index += 1) {
      const centerX = 140 + ((index * 173) % 440);
      const platform = scene.add.rectangle(centerX, y, runConfig.platformWidthPx || 150, runConfig.platformHeightPx || 18, 0x2f4150);
      scene.display.platformsGroup.add(platform);
      y -= index === 0 ? firstGap : minGap + ((index * 37) % (maxGap - minGap + 1));
    }
    scene.display.platformsGroup.refresh();
  }

  function applyRunControls(scene, time) {
    const body = scene.display.player && scene.display.player.body;
    if (!body || scene.localRun.dead) {
      return;
    }
    const runConfig = config.runPhysics || {};
    const intent = resolveDirectionalControlIntent(state.controls);
    if (intent.horizontal !== 0) {
      body.setAccelerationX(intent.horizontal * (runConfig.horizontalAccelerationX || 2600));
    } else {
      body.setAccelerationX(0);
    }
    const grounded = Boolean(body.blocked.down || body.touching.down || scene.localRun.grounded);
    if (grounded) {
      scene.localRun.lastGroundedAtMs = time;
    }
    if (intent.jumpPressed) {
      scene.localRun.lastJumpPressedAtMs = time;
    }
    const canCoyoteJump = time - scene.localRun.lastGroundedAtMs <= (runConfig.coyoteTimeMs || 90);
    const hasBufferedJump =
      scene.localRun.lastJumpPressedAtMs !== null &&
      time - scene.localRun.lastJumpPressedAtMs <= (runConfig.jumpBufferMs || 110);
    if (hasBufferedJump && canCoyoteJump) {
      body.setVelocityY(runConfig.jumpVelocityY || -760);
      scene.localRun.lastJumpPressedAtMs = null;
      scene.localRun.grounded = false;
    }
  }
```

Call `applyRunControls(this, time)` from the scene `update(time)` method and report score when the local best height increases:

```js
      update(time) {
        applyRunControls(this, time);
        updateRunCameraAndScore(this, time);
      }
```

- [ ] **Step 6: Add score reporting from the local run**

Add:

```js
  function updateRunCameraAndScore(scene, time) {
    const player = scene.display.player;
    if (!player || !player.body) {
      return;
    }
    const startY = 660;
    const heightPx = Math.max(0, Math.round(startY - player.y));
    scene.localRun.bestHeightPx = Math.max(scene.localRun.bestHeightPx, heightPx);
    scene.cameras.main.scrollY = Math.min(scene.cameras.main.scrollY, player.y - 430);
    const cadence = Number(config.runPhysics && config.runPhysics.scoreReportCadenceMs) || 250;
    if (time - scene.localRun.lastReportedAtMs >= cadence && scene.localRun.bestHeightPx !== scene.localRun.lastReportedScore) {
      scene.localRun.lastReportedAtMs = time;
      scene.localRun.lastReportedScore = scene.localRun.bestHeightPx;
      void reportRunState("running", scene.localRun.bestHeightPx);
    }
    if (!scene.localRun.dead && player.y > scene.cameras.main.scrollY + 820) {
      scene.localRun.dead = true;
      void reportRunState("dead", scene.localRun.bestHeightPx, { runEndedAtMs: Date.now() });
      resultsOverlay.hidden = false;
      finalPlacement.textContent = "Score: " + scene.localRun.bestHeightPx;
    }
  }
```

- [ ] **Step 7: Run the browser shell tests**

Run: `npm test -- tests/wis483-browser-shell.test.ts`

Expected: PASS.

- [ ] **Step 8: Commit Task 4**

```bash
git add src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts
git commit -m "feat: run playable physics locally with phaser"
```

## Task 5: Add Live Lobby Leaderboard UI

**Files:**
- Modify: `src/playable/browser-shell.ts`
- Modify: `tests/wis483-browser-shell.test.ts`

- [ ] **Step 1: Add failing shell assertions for leaderboard UI**

In `tests/wis483-browser-shell.test.ts`, add to the shell rendering test:

```ts
    expect(html).toContain('id="lobby-leaderboard"');
    expect(html).toContain('id="hud-current-score"');
    expect(html).toContain('id="hud-best-score"');
    expect(html).toContain("renderLobbyLeaderboard");
```

- [ ] **Step 2: Run the failing shell test**

Run: `npm test -- tests/wis483-browser-shell.test.ts`

Expected: FAIL until the UI elements exist.

- [ ] **Step 3: Add leaderboard markup**

In `src/playable/browser-shell.ts`, add these elements to the HUD/playfield markup:

```html
<div class="score-strip" aria-label="Run scores">
  <span id="hud-current-score">Score --</span>
  <span id="hud-best-score">Best --</span>
</div>
<aside id="lobby-leaderboard" class="lobby-leaderboard" aria-label="Live lobby leaderboard"></aside>
```

Add CSS in the generated style block:

```css
.score-strip {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  font-weight: 700;
}

.lobby-leaderboard {
  position: absolute;
  right: 14px;
  top: 56px;
  width: 178px;
  display: grid;
  gap: 6px;
  z-index: 12;
  pointer-events: none;
}

.leaderboard-row {
  display: grid;
  grid-template-columns: 24px 1fr auto;
  gap: 6px;
  align-items: center;
  padding: 6px 8px;
  border: 1px solid rgba(255,255,255,0.38);
  border-radius: 6px;
  background: rgba(18, 34, 44, 0.76);
  color: #fff;
  box-shadow: 0 8px 18px rgba(8, 16, 24, 0.18);
}

.leaderboard-row small {
  color: rgba(255,255,255,0.72);
  font-size: 10px;
}
```

- [ ] **Step 4: Render live lobby rows**

Add:

```js
  function renderLobbyLeaderboard(flow) {
    const panel = document.getElementById("lobby-leaderboard");
    if (!panel) {
      return;
    }
    const entries = flow && flow.lobbyLeaderboard && Array.isArray(flow.lobbyLeaderboard.entries)
      ? flow.lobbyLeaderboard.entries
      : [];
    panel.innerHTML = entries.slice(0, 6).map((entry) => (
      '<div class="leaderboard-row">' +
        '<strong>#' + escapeHtml(String(entry.rank || 1)) + '</strong>' +
        '<span>' + escapeHtml(String(entry.displayName || entry.playerId)) +
          '<br><small>' + escapeHtml(String(entry.status || "idle")) + '</small></span>' +
        '<b>' + escapeHtml(String(entry.currentScore || 0)) + '</b>' +
      '</div>'
    )).join("");
  }
```

Update `renderCompactHud(flow)` to use run score fields:

```js
    const entry = flow && flow.lobbyLeaderboard && Array.isArray(flow.lobbyLeaderboard.entries)
      ? flow.lobbyLeaderboard.entries.find((item) => item.playerId === state.humanPlayerId)
      : null;
    document.getElementById("hud-current-score").textContent = "Score " + (entry ? entry.currentScore : 0);
    document.getElementById("hud-best-score").textContent = "Best " + (entry ? entry.bestScore : 0);
    renderLobbyLeaderboard(flow);
```

Add `escapeHtml` if it does not already exist:

```js
  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }
```

- [ ] **Step 5: Run the shell tests**

Run: `npm test -- tests/wis483-browser-shell.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit Task 5**

```bash
git add src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts
git commit -m "feat: show live lobby leaderboard in playable"
```

## Task 6: Full Verification And Browser Evidence

**Files:**
- Create: `docs/ux/evidence/WIS-529-independent-lobby-phaser-verification.md`

- [ ] **Step 1: Run targeted tests**

Run:

```bash
npm test -- tests/independent-lobby-run-state.test.ts tests/http-room-transport.test.ts tests/phaser-run-config.test.ts tests/wis483-browser-shell.test.ts
```

Expected: all targeted tests pass.

- [ ] **Step 2: Run full test suite**

Run: `npm test`

Expected: all tests pass. If unrelated pre-existing dirty worktree changes cause failures, capture the exact failing test names and failure messages in the final handoff.

- [ ] **Step 3: Run the build**

Run: `npm run build`

Expected: TypeScript build passes.

- [ ] **Step 4: Start the browser playable**

Run: `npm run play:browser`

Expected output includes:

```text
Browser playable shell live at http://127.0.0.1:<port>
Transport API at http://127.0.0.1:<port>
```

Open the shell URL in the in-app browser.

- [ ] **Step 5: Manual browser checks**

Record these observations:

- First platform can be reached with normal jump timing.
- Horizontal correction works while airborne.
- Landing does not auto-bounce.
- Score increases by height and does not decrease while falling.
- Restart resets current score and preserves best score.
- Live lobby leaderboard shows player status, current score, and best score.
- Canvas is nonblank and no console-visible runtime error blocks play.

- [ ] **Step 6: Create verification evidence**

Create `docs/ux/evidence/WIS-529-independent-lobby-phaser-verification.md`:

```md
# WIS-529 Independent Lobby Phaser Verification

Date: 2026-04-26

## Commands

- `npm test -- tests/independent-lobby-run-state.test.ts tests/http-room-transport.test.ts tests/phaser-run-config.test.ts tests/wis483-browser-shell.test.ts`
- `npm test`
- `npm run build`
- `npm run play:browser`

## Browser Checks

- First platform reachable: PASS
- Air control correction: PASS
- Manual landing without auto-bounce: PASS
- Height score monotonic during a run: PASS
- Restart preserves best score: PASS
- Live lobby leaderboard visible: PASS
- Canvas nonblank: PASS

## Notes

The playable now uses Phaser Arcade Physics for the local precision platformer run. The server receives throttled run-state updates and projects lobby scores independently from shared-world simulation.
```

- [ ] **Step 7: Commit verification**

```bash
git add docs/ux/evidence/WIS-529-independent-lobby-phaser-verification.md
git commit -m "test: verify independent lobby phaser playable"
```

## Self-Review Checklist

- Spec coverage: Tasks cover Phaser Arcade Physics, independent runs, live height scoring, leaderboard status, first-platform reachability, restart semantics, HTTP score updates, UI, and verification.
- Risk containment: Existing shared-world simulation is left in place for older tests; the browser playable switches to the new independent-run path.
- Test-first flow: Each code task starts with failing tests before implementation.
- Commit cadence: Each task ends with a focused commit.
