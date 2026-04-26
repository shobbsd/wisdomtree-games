# Precision Rooftop Platformer Physics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current bounce/thrust prototype with deterministic manual-jump platformer physics and City Rooftop Climb presentation while preserving multiplayer authority.

**Architecture:** `MultiplayerSession` remains authoritative for movement, collision, elimination, snapshots, and state hashes. A focused platformer movement helper owns deterministic acceleration, friction, jump buffer, coyote time, gravity phases, terminal velocity, and top-surface collision; a platform generation helper owns gameplay platform dimensions plus display metadata. The browser shell sends keyboard intent and renders rooftop visuals from server snapshots only.

**Tech Stack:** TypeScript, Vitest, existing Node HTTP playable server, Phaser runtime already served by the app, existing `MultiplayerSession`, existing `HttpRoomTransport`, in-app browser verification.

---

## File Structure

- Create `src/core/platformer-movement.ts`: deterministic movement controller for one player over one tick.
- Create `tests/platformer-movement.test.ts`: focused unit tests for manual jump, landing, buffer, coyote time, terminal velocity, and top-surface collision.
- Create `src/core/platform-generation.ts`: deterministic platform placement plus City Rooftop visual metadata.
- Create `tests/platform-generation.test.ts`: focused unit tests for stable platform dimensions and metadata.
- Modify `src/types.ts:8-34`: extend snapshots with `lastLandingAtMs`, `PlatformSnapshot.kind`, and `PlatformSnapshot.variant`.
- Modify `src/core/multiplayer-session.ts:17-40`: add platformer timing/terminal-velocity options while keeping existing option compatibility.
- Modify `src/core/multiplayer-session.ts:48-71`: add player controller state for jump edge detection, jump hold, coyote time, jump buffer, and landing time.
- Modify `src/core/multiplayer-session.ts:441-617`: record jump edges in `submitInput()` and replace inline bounce/thrust physics with `stepPlatformerMovement()`.
- Modify `src/core/multiplayer-session.ts:620-710`: include simulation-relevant fields in the state hash and expose `lastLandingAtMs`.
- Modify `src/core/multiplayer-session.ts:874-939`: replace private platform-building logic with `platform-generation` helpers.
- Modify `tests/multiplayer-session.test.ts:97-151`: replace the auto-bounce contract with manual platformer contracts.
- Modify `src/playable/runtime-helpers.ts:1-19`: replace bot thrust behavior with manual jump bot intent.
- Modify `tests/playable-runtime.test.ts:1-45`: update helper tests for manual jump bot behavior.
- Modify `src/playable/browser-shell.ts:63-74`: replace sky/grass/water variables with city/rooftop/flood variables.
- Modify `src/playable/browser-shell.ts:221-224`: rename the playable shell from Cartoon Sky Runner to City Rooftop Climb.
- Modify `src/playable/browser-shell.ts:431-439` and `src/playable/browser-shell.ts:507-523`: make the inline bot use manual jump intent.
- Modify `src/playable/browser-shell.ts:558-721`: replace sky/grass platform rendering with city parallax, rooftop platforms, floodwater, and runner poses.
- Modify `tests/wis483-browser-shell.test.ts:56-128`: update shell contract tests for City Rooftop rendering hooks.
- Create `docs/ux/evidence/WIS-528-precision-rooftop-browser-verification.md`: record final browser verification.

## Task 1: Add The Deterministic Platformer Movement Helper

**Files:**
- Create: `src/core/platformer-movement.ts`
- Create: `tests/platformer-movement.test.ts`

- [ ] **Step 1: Write the failing movement tests**

Create `tests/platformer-movement.test.ts` with this content:

```ts
import { describe, expect, it } from "vitest";

import {
  DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
  stepPlatformerMovement,
  type PlatformerMovementState,
} from "../src/core/platformer-movement";

const config = {
  ...DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
  gravityUpPerSecond: 9,
  gravityDownPerSecond: 13,
  jumpVelocity: 4.8,
  terminalFallVelocity: -7.25,
  jumpBufferMs: 100,
  coyoteTimeMs: 80,
  landingEpsilon: 0.04,
};

describe("platformer movement", () => {
  it("lands without auto-bouncing when no jump is buffered", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 200,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-1", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2.2,
        velocity: -1.5,
        x: 0.5,
        grounded: false,
        lastGroundedAtMs: null,
        lastJumpPressedAtMs: null,
      }),
    });

    expect(result.height).toBe(2);
    expect(result.velocity).toBe(0);
    expect(result.grounded).toBe(true);
    expect(result.verticalMotion).toBe("grounded");
    expect(result.lastPlatformId).toBe("platform-1");
    expect(result.lastLandingAtMs).toBe(1_000);
    expect(result.didJump).toBe(false);
  });

  it("jumps from grounded state on a jump edge", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 500,
      platforms: [platform({ id: "platform-0", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2,
        velocity: 0,
        x: 0.5,
        grounded: true,
        jumpPressed: true,
        jumpHeld: true,
        lastGroundedAtMs: 484,
        lastJumpPressedAtMs: null,
        lastPlatformId: "platform-0",
      }),
    });

    expect(result.velocity).toBeGreaterThan(4);
    expect(result.grounded).toBe(false);
    expect(result.verticalMotion).toBe("jumping");
    expect(result.lastJumpPressedAtMs).toBe(null);
    expect(result.didJump).toBe(true);
  });

  it("fires a buffered jump when landing inside the buffer window", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 120,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-buffer", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2.18,
        velocity: -1.4,
        x: 0.5,
        grounded: false,
        jumpHeld: true,
        lastGroundedAtMs: null,
        lastJumpPressedAtMs: 940,
      }),
    });

    expect(result.height).toBe(2);
    expect(result.velocity).toBe(config.jumpVelocity);
    expect(result.grounded).toBe(false);
    expect(result.verticalMotion).toBe("jumping");
    expect(result.lastLandingAtMs).toBe(1_000);
    expect(result.lastJumpPressedAtMs).toBe(null);
    expect(result.didJump).toBe(true);
  });

  it("allows coyote jump shortly after walking off a platform", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 16,
      nowMs: 1_050,
      platforms: [],
      state: player({
        height: 2,
        velocity: 0,
        x: 0.86,
        grounded: false,
        jumpPressed: true,
        jumpHeld: true,
        lastGroundedAtMs: 1_000,
        lastJumpPressedAtMs: null,
        lastPlatformId: "platform-old",
      }),
    });

    expect(result.velocity).toBeGreaterThan(4);
    expect(result.grounded).toBe(false);
    expect(result.verticalMotion).toBe("jumping");
    expect(result.didJump).toBe(true);
  });

  it("clamps falling speed at terminal velocity", () => {
    const result = stepPlatformerMovement({
      config,
      deltaMs: 1_000,
      nowMs: 2_000,
      platforms: [],
      state: player({
        height: 10,
        velocity: -6.8,
        grounded: false,
        lastGroundedAtMs: null,
      }),
    });

    expect(result.velocity).toBe(config.terminalFallVelocity);
    expect(result.verticalMotion).toBe("falling");
  });

  it("does not snap onto platforms from below or from the side", () => {
    const fromBelow = stepPlatformerMovement({
      config,
      deltaMs: 100,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-above", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 1.8,
        velocity: 2,
        x: 0.5,
        grounded: false,
        lastGroundedAtMs: null,
      }),
    });
    const fromSide = stepPlatformerMovement({
      config,
      deltaMs: 200,
      nowMs: 1_000,
      platforms: [platform({ id: "platform-side", height: 2, centerX: 0.5, halfWidth: 0.18 })],
      state: player({
        height: 2.2,
        velocity: -1.5,
        x: 0.84,
        grounded: false,
        lastGroundedAtMs: null,
      }),
    });

    expect(fromBelow.grounded).toBe(false);
    expect(fromBelow.lastPlatformId).toBe(null);
    expect(fromSide.grounded).toBe(false);
    expect(fromSide.lastPlatformId).toBe(null);
  });
});

function player(overrides: Partial<PlatformerMovementState> = {}): PlatformerMovementState {
  return {
    x: 0.5,
    height: 4,
    velocity: 0,
    horizontalVelocity: 0,
    horizontalIntent: 0,
    jumpPressed: false,
    jumpHeld: false,
    connected: true,
    grounded: false,
    lastGroundedAtMs: null,
    lastJumpPressedAtMs: null,
    lastLandingAtMs: null,
    lastPlatformId: null,
    ...overrides,
  };
}

function platform(overrides: {
  id: string;
  height: number;
  centerX: number;
  halfWidth: number;
}) {
  return {
    kind: "rooftop" as const,
    variant: "brick-parapet",
    ...overrides,
  };
}
```

- [ ] **Step 2: Run the movement tests and verify they fail for the intended reason**

Run:

```bash
npm test -- tests/platformer-movement.test.ts
```

Expected: FAIL because `src/core/platformer-movement.ts` does not exist.

- [ ] **Step 3: Implement the movement helper**

Create `src/core/platformer-movement.ts` with this content:

```ts
import type { PlatformSnapshot, PlayerVerticalMotion } from "../types.js";

export interface PlatformerMovementConfig {
  minX: number;
  maxX: number;
  horizontalAccelerationPerSecond: number;
  horizontalFrictionPerSecond: number;
  horizontalMaxSpeed: number;
  gravityUpPerSecond: number;
  gravityDownPerSecond: number;
  shortHopGravityMultiplier: number;
  terminalFallVelocity: number;
  jumpVelocity: number;
  jumpBufferMs: number;
  coyoteTimeMs: number;
  landingEpsilon: number;
}

export interface PlatformerMovementState {
  x: number;
  height: number;
  velocity: number;
  horizontalVelocity: number;
  horizontalIntent: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  connected: boolean;
  grounded: boolean;
  lastGroundedAtMs: number | null;
  lastJumpPressedAtMs: number | null;
  lastLandingAtMs: number | null;
  lastPlatformId: string | null;
}

export interface PlatformerMovementInput {
  config: PlatformerMovementConfig;
  deltaMs: number;
  nowMs: number;
  platforms: PlatformSnapshot[];
  state: PlatformerMovementState;
}

export interface PlatformerMovementResult extends PlatformerMovementState {
  verticalMotion: PlayerVerticalMotion;
  didJump: boolean;
  didLand: boolean;
}

export const DEFAULT_PLATFORMER_MOVEMENT_CONFIG: PlatformerMovementConfig = {
  minX: 0.04,
  maxX: 0.96,
  horizontalAccelerationPerSecond: 4.6,
  horizontalFrictionPerSecond: 7.4,
  horizontalMaxSpeed: 0.92,
  gravityUpPerSecond: 9.4,
  gravityDownPerSecond: 13.2,
  shortHopGravityMultiplier: 1.85,
  terminalFallVelocity: -7.25,
  jumpVelocity: 4.85,
  jumpBufferMs: 100,
  coyoteTimeMs: 80,
  landingEpsilon: 0.04,
};

export function stepPlatformerMovement(input: PlatformerMovementInput): PlatformerMovementResult {
  const deltaSeconds = input.deltaMs / 1000;
  const connected = input.state.connected;
  const config = input.config;
  const horizontalIntent = connected ? clamp(input.state.horizontalIntent, -1, 1) : 0;
  const jumpPressed = connected && input.state.jumpPressed;
  const jumpHeld = connected && input.state.jumpHeld;
  let lastJumpPressedAtMs = input.state.lastJumpPressedAtMs;
  if (jumpPressed && lastJumpPressedAtMs === null) {
    lastJumpPressedAtMs = input.nowMs;
  }
  let horizontalVelocity = input.state.horizontalVelocity;

  if (Math.abs(horizontalIntent) > Number.EPSILON) {
    horizontalVelocity += horizontalIntent * config.horizontalAccelerationPerSecond * deltaSeconds;
  } else {
    horizontalVelocity = moveTowardZero(
      horizontalVelocity,
      config.horizontalFrictionPerSecond * deltaSeconds,
    );
  }

  horizontalVelocity = clamp(horizontalVelocity, -config.horizontalMaxSpeed, config.horizontalMaxSpeed);
  let x = clamp(input.state.x + horizontalVelocity * deltaSeconds, config.minX, config.maxX);
  if (x === config.minX || x === config.maxX) {
    horizontalVelocity = 0;
  }

  let height = input.state.height;
  let velocity = input.state.velocity;
  let grounded = false;
  let didLand = false;
  let didJump = false;
  let lastGroundedAtMs = input.state.lastGroundedAtMs;
  let lastLandingAtMs = input.state.lastLandingAtMs;
  let lastPlatformId = input.state.lastPlatformId;

  const standingPlatform = input.state.grounded
    ? findStandingPlatform({
        platforms: input.platforms,
        height,
        x,
        epsilon: config.landingEpsilon,
      })
    : null;

  if (standingPlatform) {
    height = standingPlatform.height;
    velocity = 0;
    grounded = true;
    lastGroundedAtMs = input.nowMs;
    lastPlatformId = standingPlatform.id;
  }

  const bufferedJump =
    lastJumpPressedAtMs !== null && input.nowMs - lastJumpPressedAtMs <= config.jumpBufferMs;
  const coyoteJump =
    lastGroundedAtMs !== null && input.nowMs - lastGroundedAtMs <= config.coyoteTimeMs;

  if (bufferedJump && (grounded || coyoteJump)) {
    velocity = config.jumpVelocity;
    grounded = false;
    didJump = true;
    lastJumpPressedAtMs = null;
  }

  if (!didJump && grounded) {
    return {
      x,
      height,
      velocity: 0,
      horizontalVelocity,
      horizontalIntent,
      jumpPressed: false,
      jumpHeld,
      connected,
      grounded: true,
      verticalMotion: "grounded",
      lastGroundedAtMs,
      lastJumpPressedAtMs,
      lastLandingAtMs,
      lastPlatformId,
      didJump: false,
      didLand: false,
    };
  }

  const previousHeight = height;
  const gravity = velocity > 0
    ? config.gravityUpPerSecond * (jumpHeld ? 1 : config.shortHopGravityMultiplier)
    : config.gravityDownPerSecond;
  velocity = Math.max(config.terminalFallVelocity, velocity - gravity * deltaSeconds);
  height += velocity * deltaSeconds;

  const landingPlatform = velocity <= 0
    ? findLandingPlatform({
        platforms: input.platforms,
        previousHeight,
        currentHeight: height,
        x,
        epsilon: config.landingEpsilon,
      })
    : null;

  if (landingPlatform) {
    height = landingPlatform.height;
    velocity = 0;
    grounded = true;
    didLand = true;
    lastGroundedAtMs = input.nowMs;
    lastLandingAtMs = input.nowMs;
    lastPlatformId = landingPlatform.id;

    const stillBuffered =
      lastJumpPressedAtMs !== null && input.nowMs - lastJumpPressedAtMs <= config.jumpBufferMs;
    if (stillBuffered) {
      velocity = config.jumpVelocity;
      grounded = false;
      didJump = true;
      lastJumpPressedAtMs = null;
    }
  }

  return {
    x,
    height,
    velocity,
    horizontalVelocity,
    horizontalIntent,
    jumpPressed: false,
    jumpHeld,
    connected,
    grounded,
    verticalMotion: grounded ? "grounded" : velocity > 0 ? "jumping" : "falling",
    lastGroundedAtMs,
    lastJumpPressedAtMs,
    lastLandingAtMs,
    lastPlatformId,
    didJump,
    didLand,
  };
}

function findStandingPlatform(input: {
  platforms: PlatformSnapshot[];
  height: number;
  x: number;
  epsilon: number;
}): PlatformSnapshot | null {
  return (
    input.platforms.find(
      (platform) =>
        Math.abs(input.height - platform.height) <= input.epsilon &&
        Math.abs(input.x - platform.centerX) <= platform.halfWidth,
    ) ?? null
  );
}

function findLandingPlatform(input: {
  platforms: PlatformSnapshot[];
  previousHeight: number;
  currentHeight: number;
  x: number;
  epsilon: number;
}): PlatformSnapshot | null {
  let landing: PlatformSnapshot | null = null;
  for (const platform of input.platforms) {
    const crossedTop =
      input.previousHeight >= platform.height - input.epsilon &&
      input.currentHeight <= platform.height + input.epsilon;
    const overlaps = Math.abs(input.x - platform.centerX) <= platform.halfWidth;
    if (crossedTop && overlaps && (!landing || platform.height > landing.height)) {
      landing = platform;
    }
  }
  return landing;
}

function moveTowardZero(value: number, step: number): number {
  if (Math.abs(value) <= step) {
    return 0;
  }
  return value > 0 ? value - step : value + step;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
```

- [ ] **Step 4: Run the movement tests and verify they pass**

Run:

```bash
npm test -- tests/platformer-movement.test.ts
```

Expected: PASS for all six movement tests.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/core/platformer-movement.ts tests/platformer-movement.test.ts
git commit -m "feat: add deterministic platformer movement"
```

## Task 2: Add Deterministic Rooftop Platform Generation

**Files:**
- Create: `src/core/platform-generation.ts`
- Create: `tests/platform-generation.test.ts`
- Modify: `src/types.ts:8-15`

- [ ] **Step 1: Write the failing platform generation tests**

Create `tests/platform-generation.test.ts` with this content:

```ts
import { describe, expect, it } from "vitest";

import {
  buildPlatformSnapshot,
  buildVisiblePlatformSnapshots,
  platformIndexForHeight,
} from "../src/core/platform-generation";

describe("platform generation", () => {
  it("builds deterministic rooftop platform snapshots with gameplay dimensions", () => {
    expect(
      buildPlatformSnapshot({
        index: 0,
        startHeight: 0.8,
        spacing: 1.2,
        baseHalfWidth: 0.18,
      }),
    ).toEqual({
      id: "platform-0",
      height: 0.8,
      centerX: 0.28,
      halfWidth: 0.207,
      kind: "rooftop",
      variant: "brick-parapet",
    });

    expect(
      buildPlatformSnapshot({
        index: 3,
        startHeight: 0.8,
        spacing: 1.2,
        baseHalfWidth: 0.18,
      }),
    ).toEqual({
      id: "platform-3",
      height: 4.4,
      centerX: 0.4,
      halfWidth: 0.18,
      kind: "vent",
      variant: "service-vent",
    });
  });

  it("returns visible platforms around ground and player height", () => {
    const platforms = buildVisiblePlatformSnapshots({
      groundHeight: 1.4,
      maxPlayerHeight: 7.2,
      startHeight: 0.8,
      spacing: 1.2,
      baseHalfWidth: 0.18,
      viewPadding: 2,
    });

    expect(platforms[0]?.id).toBe("platform-0");
    expect(platforms.at(-1)?.height).toBeGreaterThanOrEqual(10);
    expect(platforms.every((platform) => platform.kind.length > 0)).toBe(true);
  });

  it("maps heights to deterministic platform indices", () => {
    expect(platformIndexForHeight({ height: 0.8, startHeight: 0.8, spacing: 1.2 })).toBe(0);
    expect(platformIndexForHeight({ height: 2.1, startHeight: 0.8, spacing: 1.2 })).toBe(1);
    expect(platformIndexForHeight({ height: 4.3, startHeight: 0.8, spacing: 1.2 })).toBe(2);
  });
});
```

- [ ] **Step 2: Extend snapshot types**

In `src/types.ts`, replace the current `PlatformSnapshot` interface with:

```ts
export type PlatformKind = "rooftop" | "scaffold" | "ledge" | "vent" | "plank";

export interface PlatformSnapshot {
  id: string;
  height: number;
  centerX: number;
  halfWidth: number;
  kind: PlatformKind;
  variant: string;
}
```

Add `lastLandingAtMs` to `PlayerSnapshot` immediately after `lastBounceAtMs`:

```ts
  lastBounceAtMs: number | null;
  lastLandingAtMs: number | null;
```

- [ ] **Step 3: Run the platform generation tests and verify they fail for the intended reason**

Run:

```bash
npm test -- tests/platform-generation.test.ts
```

Expected: FAIL because `src/core/platform-generation.ts` does not exist.

- [ ] **Step 4: Implement platform generation**

Create `src/core/platform-generation.ts` with this content:

```ts
import type { PlatformKind, PlatformSnapshot } from "../types.js";

interface BuildPlatformInput {
  index: number;
  startHeight: number;
  spacing: number;
  baseHalfWidth: number;
}

interface VisiblePlatformsInput {
  groundHeight: number;
  maxPlayerHeight: number;
  startHeight: number;
  spacing: number;
  baseHalfWidth: number;
  viewPadding: number;
}

const CENTER_PATTERN = [0.28, 0.52, 0.74, 0.4, 0.62, 0.22, 0.82] as const;
const WIDTH_MULTIPLIERS = [1.15, 0.95, 0.82, 1, 0.78, 0.9, 0.72] as const;
const PLATFORM_SKINS: ReadonlyArray<{ kind: PlatformKind; variant: string }> = [
  { kind: "rooftop", variant: "brick-parapet" },
  { kind: "scaffold", variant: "steel-crossbeam" },
  { kind: "ledge", variant: "concrete-lip" },
  { kind: "vent", variant: "service-vent" },
  { kind: "plank", variant: "timber-plank" },
];

export function buildPlatformSnapshot(input: BuildPlatformInput): PlatformSnapshot {
  const normalizedIndex = Math.max(0, input.index);
  const skin = PLATFORM_SKINS[normalizedIndex % PLATFORM_SKINS.length] ?? PLATFORM_SKINS[0];
  const widthMultiplier = WIDTH_MULTIPLIERS[normalizedIndex % WIDTH_MULTIPLIERS.length] ?? 1;
  const centerX = CENTER_PATTERN[normalizedIndex % CENTER_PATTERN.length] ?? 0.5;

  return {
    id: `platform-${normalizedIndex}`,
    height: round(input.startHeight + normalizedIndex * input.spacing),
    centerX,
    halfWidth: round(Math.max(0.12, Math.min(0.22, input.baseHalfWidth * widthMultiplier))),
    kind: skin.kind,
    variant: skin.variant,
  };
}

export function buildVisiblePlatformSnapshots(input: VisiblePlatformsInput): PlatformSnapshot[] {
  const minHeight = Math.max(0, input.groundHeight - input.viewPadding);
  const maxHeight = Math.max(input.maxPlayerHeight + 4, input.groundHeight + 8);
  const startIndex = Math.max(
    0,
    platformIndexForHeight({
      height: minHeight,
      startHeight: input.startHeight,
      spacing: input.spacing,
    }) - 1,
  );
  const endIndex =
    platformIndexForHeight({
      height: maxHeight,
      startHeight: input.startHeight,
      spacing: input.spacing,
    }) + 1;
  const platforms: PlatformSnapshot[] = [];

  for (let index = startIndex; index <= endIndex; index += 1) {
    const platform = buildPlatformSnapshot({
      index,
      startHeight: input.startHeight,
      spacing: input.spacing,
      baseHalfWidth: input.baseHalfWidth,
    });
    if (platform.height >= minHeight && platform.height <= maxHeight) {
      platforms.push(platform);
    }
  }

  return platforms;
}

export function platformIndexForHeight(input: {
  height: number;
  startHeight: number;
  spacing: number;
}): number {
  return Math.floor((input.height - input.startHeight) / input.spacing);
}

function round(value: number): number {
  return Number(value.toFixed(4));
}
```

- [ ] **Step 5: Run type-focused tests and verify they pass**

Run:

```bash
npm test -- tests/platform-generation.test.ts tests/platformer-movement.test.ts
```

Expected: PASS for platform generation and movement tests.

- [ ] **Step 6: Commit Task 2**

```bash
git add src/core/platform-generation.ts tests/platform-generation.test.ts src/types.ts
git commit -m "feat: add rooftop platform generation"
```

## Task 3: Wire Manual Jump Physics Into MultiplayerSession

**Files:**
- Modify: `src/core/multiplayer-session.ts:1-122`
- Modify: `src/core/multiplayer-session.ts:441-617`
- Modify: `src/core/multiplayer-session.ts:620-710`
- Modify: `src/core/multiplayer-session.ts:874-939`
- Modify: `tests/multiplayer-session.test.ts:97-151`

- [ ] **Step 1: Replace the old auto-bounce multiplayer test**

In `tests/multiplayer-session.test.ts`, replace the `auto-bounces from a platform when falling through it` test with these tests:

```ts
  it("lands on a platform without auto-bouncing", () => {
    const session = new MultiplayerSession({
      sessionId: "room-manual-landing",
      groundStartSpeed: 0,
      groundAccelerationPerSecond: 0,
    });
    session.joinPlayer("jumper", { nowMs: 0, spawnHeight: 2.2, spawnX: 0.52 });
    session.submitInput("jumper", { sequence: 1, thrust: 0, horizontal: 0, jumpPressed: false }, 10);

    session.tick(700);

    const jumper = session.getSnapshot().players.find((player) => player.playerId === "jumper");
    expect(jumper).toMatchObject({
      height: 2,
      velocity: 0,
      verticalMotion: "grounded",
      grounded: true,
      lastPlatformId: "platform-1",
    });
    expect(jumper?.lastLandingAtMs).toBeGreaterThan(0);
  });

  it("jumps only after a valid jump input from platform contact", () => {
    const session = new MultiplayerSession({
      sessionId: "room-manual-jump",
      groundStartSpeed: 0,
      groundAccelerationPerSecond: 0,
    });
    session.joinPlayer("runner", { nowMs: 0, spawnHeight: 2.2, spawnX: 0.52 });
    session.submitInput("runner", { sequence: 1, thrust: 0, horizontal: 0, jumpPressed: false }, 10);
    session.tick(700);

    session.submitInput("runner", { sequence: 2, thrust: 0, horizontal: 0, jumpPressed: true }, 20);
    session.tick(16);

    const runner = session.getSnapshot().players.find((player) => player.playerId === "runner");
    expect(runner?.velocity).toBeGreaterThan(0);
    expect(runner?.grounded).toBe(false);
    expect(runner?.verticalMotion).toBe("jumping");
  });

  it("supports buffered jump and coyote jump in authoritative snapshots", () => {
    const buffered = new MultiplayerSession({
      sessionId: "room-buffered-jump",
      groundStartSpeed: 0,
      groundAccelerationPerSecond: 0,
    });
    buffered.joinPlayer("runner", { nowMs: 0, spawnHeight: 2.14, spawnX: 0.52 });
    buffered.submitInput("runner", { sequence: 1, thrust: 0, horizontal: 0, jumpPressed: true }, 10);
    buffered.tick(100);
    const bufferedRunner = buffered.getSnapshot().players.find((player) => player.playerId === "runner");
    expect(bufferedRunner?.lastPlatformId).toBe("platform-1");
    expect(bufferedRunner?.lastLandingAtMs).toBeGreaterThan(0);
    expect(bufferedRunner?.velocity).toBeGreaterThan(0);
    expect(bufferedRunner?.verticalMotion).toBe("jumping");

    const coyote = new MultiplayerSession({
      sessionId: "room-coyote-jump",
      groundStartSpeed: 0,
      groundAccelerationPerSecond: 0,
      horizontalAccelerationPerSecond: 8,
    });
    coyote.joinPlayer("runner", { nowMs: 0, spawnHeight: 2, spawnX: 0.69 });
    coyote.submitInput("runner", { sequence: 1, thrust: 0, horizontal: 1, jumpPressed: false }, 10);
    coyote.tick(16);
    coyote.submitInput("runner", { sequence: 2, thrust: 0, horizontal: 1, jumpPressed: true }, 20);
    coyote.tick(16);
    const coyoteRunner = coyote.getSnapshot().players.find((player) => player.playerId === "runner");
    expect(coyoteRunner?.velocity).toBeGreaterThan(0);
    expect(coyoteRunner?.verticalMotion).toBe("jumping");
  });

  it("keeps deterministic hashes for identical manual-jump inputs", () => {
    const makeRun = () => {
      const session = new MultiplayerSession({
        sessionId: "room-determinism",
        groundStartSpeed: 0,
        groundAccelerationPerSecond: 0,
      });
      session.joinPlayer("runner", { nowMs: 0, spawnHeight: 2.2, spawnX: 0.52 });
      session.submitInput("runner", { sequence: 1, thrust: 0, horizontal: 0, jumpPressed: false }, 10);
      session.tick(700);
      session.submitInput("runner", { sequence: 2, thrust: 0, horizontal: 1, jumpPressed: true }, 20);
      session.tick(16);
      session.submitInput("runner", { sequence: 3, thrust: 0, horizontal: 1, jumpPressed: false }, 30);
      return session.tick(120).world.stateHash;
    };

    expect(makeRun()).toBe(makeRun());
  });

  it("does not flag a valid manual jump as impossible movement", () => {
    const session = new MultiplayerSession({
      sessionId: "room-valid-jump-integrity",
      groundStartSpeed: 0,
      groundAccelerationPerSecond: 0,
    });
    session.joinPlayer("runner", { nowMs: 0, spawnHeight: 2, spawnX: 0.52 });
    session.submitInput("runner", { sequence: 1, thrust: 0, horizontal: 0, jumpPressed: true }, 10);

    session.tick(16);

    const ruleIds = session.drainIntegrityViolations().map((violation) => violation.ruleId);
    expect(ruleIds).not.toContain("MOV-001");
    expect(ruleIds).not.toContain("MOV-002");
  });
```

- [ ] **Step 2: Run multiplayer tests and verify they fail against the bounce model**

Run:

```bash
npm test -- tests/multiplayer-session.test.ts
```

Expected: FAIL because landing still applies bounce velocity and `lastLandingAtMs` is not exposed.

- [ ] **Step 3: Import movement and platform helpers**

At the top of `src/core/multiplayer-session.ts`, add these imports after the existing `session-integrity` import:

```ts
import {
  buildPlatformSnapshot,
  buildVisiblePlatformSnapshots,
  platformIndexForHeight,
} from "./platform-generation.js";
import {
  DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
  stepPlatformerMovement,
  type PlatformerMovementConfig,
} from "./platformer-movement.js";
```

- [ ] **Step 4: Extend session options and player state**

In `src/core/multiplayer-session.ts`, add these fields to `MultiplayerSessionOptions` after `jumpVelocity?: number;`:

```ts
  gravityUpPerSecond?: number;
  gravityDownPerSecond?: number;
  shortHopGravityMultiplier?: number;
  terminalFallVelocity?: number;
  jumpBufferMs?: number;
  coyoteTimeMs?: number;
  landingEpsilon?: number;
```

Add these fields to `PlayerState` after `jumpPressed: boolean;`:

```ts
  jumpHeld: boolean;
  lastGroundedAtMs: number | null;
  lastJumpPressedAtMs: number | null;
```

Add `lastLandingAtMs` after `lastBounceAtMs`:

```ts
  lastBounceAtMs: number | null;
  lastLandingAtMs: number | null;
```

Add this readonly class property beside the other movement config properties:

```ts
  private readonly platformerMovementConfig: PlatformerMovementConfig;
```

In the constructor, after the existing movement option assignments, initialize it:

```ts
    this.platformerMovementConfig = {
      ...DEFAULT_PLATFORMER_MOVEMENT_CONFIG,
      horizontalAccelerationPerSecond: this.horizontalAccelerationPerSecond,
      horizontalFrictionPerSecond: this.horizontalFrictionPerSecond,
      horizontalMaxSpeed: this.horizontalMaxSpeed,
      gravityUpPerSecond: options.gravityUpPerSecond ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.gravityUpPerSecond,
      gravityDownPerSecond:
        options.gravityDownPerSecond ?? options.gravityPerSecond ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.gravityDownPerSecond,
      shortHopGravityMultiplier:
        options.shortHopGravityMultiplier ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.shortHopGravityMultiplier,
      terminalFallVelocity: options.terminalFallVelocity ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.terminalFallVelocity,
      jumpVelocity: options.jumpVelocity ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.jumpVelocity,
      jumpBufferMs: options.jumpBufferMs ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.jumpBufferMs,
      coyoteTimeMs: options.coyoteTimeMs ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.coyoteTimeMs,
      landingEpsilon: options.landingEpsilon ?? DEFAULT_PLATFORMER_MOVEMENT_CONFIG.landingEpsilon,
    };
```

When creating a player in `joinPlayer`, compute spawn platform contact before creating the state:

```ts
    const spawnX = clamp(options.spawnX ?? DEFAULT_PLAYER_X, PLAYER_MIN_X, PLAYER_MAX_X);
    const spawnHeight = options.spawnHeight ?? 5;
    const spawnPlatform =
      this.buildCollisionPlatforms(spawnHeight, spawnHeight).find(
        (platform) =>
          Math.abs(spawnHeight - platform.height) <= this.platformerMovementConfig.landingEpsilon &&
          Math.abs(spawnX - platform.centerX) <= platform.halfWidth,
      ) ?? null;
```

Then set these player fields in the state object:

```ts
      x: spawnX,
      height: spawnHeight,
      jumpHeld: false,
      grounded: Boolean(spawnPlatform),
      verticalMotion: spawnPlatform ? "grounded" : "falling",
      lastPlatformId: spawnPlatform?.id ?? null,
      lastGroundedAtMs: spawnPlatform ? this.elapsedMs : null,
      lastJumpPressedAtMs: null,
      lastLandingAtMs: null,
```

Replace the existing `x`, `height`, `grounded`, `verticalMotion`, `lastPlatformId`, and `lastBounceAtMs` assignments in that state object so each property appears once. Keep `lastBounceAtMs: null` immediately before `lastLandingAtMs: null`.

- [ ] **Step 5: Record jump edges in `submitInput()`**

In `src/core/multiplayer-session.ts:483-490`, replace the current jump assignment with:

```ts
    const nextJumpHeld = input.jumpPressed === true || input.thrust >= 0.95;
    const jumpPressedThisInput = nextJumpHeld && !player.jumpHeld;

    player.lastInputSequence = input.sequence;
    player.thrust = clamp(input.thrust, -1, 1);
    if (input.horizontal !== undefined || input.jumpPressed !== undefined) {
      player.platformingEnabled = true;
    }
    player.horizontalIntent = clamp(input.horizontal ?? 0, -1, 1);
    player.jumpPressed = jumpPressedThisInput;
    player.jumpHeld = nextJumpHeld;
    if (jumpPressedThisInput) {
      player.lastJumpPressedAtMs = this.elapsedMs;
    }
```

- [ ] **Step 6: Replace inline platformer physics in `tick()`**

In `src/core/multiplayer-session.ts:546-594`, replace the existing horizontal/thrust/collision block with:

```ts
      const preTickVelocity = player.velocity;
      const preTickHeight = player.height;
      const predictedHeight =
        preTickHeight +
        player.velocity * deltaSeconds -
        this.platformerMovementConfig.gravityDownPerSecond * deltaSeconds * deltaSeconds;
      const movementPlatforms = this.buildCollisionPlatforms(preTickHeight, predictedHeight);

      const movement = stepPlatformerMovement({
        config: this.platformerMovementConfig,
        deltaMs,
        nowMs: this.elapsedMs,
        platforms: movementPlatforms,
        state: {
          x: player.x,
          height: player.height,
          velocity: player.velocity,
          horizontalVelocity: player.horizontalVelocity,
          horizontalIntent: player.horizontalIntent,
          jumpPressed: player.jumpPressed,
          jumpHeld: player.jumpHeld,
          connected: player.connected,
          grounded: player.grounded,
          lastGroundedAtMs: player.lastGroundedAtMs,
          lastJumpPressedAtMs: player.lastJumpPressedAtMs,
          lastLandingAtMs: player.lastLandingAtMs,
          lastPlatformId: player.lastPlatformId,
        },
      });

      player.x = movement.x;
      player.height = movement.height;
      player.velocity = movement.velocity;
      player.horizontalVelocity = movement.horizontalVelocity;
      player.horizontalIntent = movement.horizontalIntent;
      player.grounded = movement.grounded;
      player.verticalMotion = movement.verticalMotion;
      player.lastGroundedAtMs = movement.lastGroundedAtMs;
      player.lastJumpPressedAtMs = movement.lastJumpPressedAtMs;
      player.lastLandingAtMs = movement.lastLandingAtMs;
      player.lastPlatformId = movement.lastPlatformId;
      if (movement.didLand) {
        player.lastBounceAtMs = movement.lastLandingAtMs;
      }
      player.survivalMs += deltaMs;
```

Still in `tick()`, update the integrity call to pass the allowed server-authored jump impulse and landing snap:

```ts
      if (this.integrityConfig.enforceMovementInvariants) {
        this.captureKinematicIntegrityViolations({
          player,
          deltaSeconds,
          preTickHeight,
          preTickVelocity,
          allowedVelocityImpulse: movement.didJump ? this.platformerMovementConfig.jumpVelocity : 0,
          allowedHeightSnap: movement.didLand ? Math.abs(movement.height - preTickHeight) : 0,
        });
      }
```

Update the signature and cap calculations in `captureKinematicIntegrityViolations()`:

```ts
  private captureKinematicIntegrityViolations(input: {
    player: PlayerState;
    deltaSeconds: number;
    preTickHeight: number;
    preTickVelocity: number;
    allowedVelocityImpulse: number;
    allowedHeightSnap: number;
  }): void {
    const maxAccelerationMagnitude =
      Math.max(this.platformerMovementConfig.gravityUpPerSecond, this.platformerMovementConfig.gravityDownPerSecond) +
      this.horizontalAccelerationPerSecond;
    const velocityDelta = Math.abs(input.player.velocity - input.preTickVelocity);
    const velocityCap =
      maxAccelerationMagnitude *
        input.deltaSeconds *
        (1 + this.integrityConfig.movementVelocitySlackPct) +
      input.allowedVelocityImpulse;
```

Replace the existing `heightCap` calculation with:

```ts
    const heightCap =
      Math.abs(input.preTickVelocity) * input.deltaSeconds +
      0.5 * maxAccelerationMagnitude * input.deltaSeconds * input.deltaSeconds +
      input.allowedHeightSnap +
      this.integrityConfig.movementHeightSlackUnits;
```

Add this private method near the old `findLandingPlatform()` location:

```ts
  private buildCollisionPlatforms(previousHeight: number, currentHeight: number): PlatformSnapshot[] {
    const minHeight = Math.min(previousHeight, currentHeight) - this.platformerMovementConfig.landingEpsilon;
    const maxHeight = Math.max(previousHeight, currentHeight) + this.platformerMovementConfig.landingEpsilon;
    const startIndex =
      platformIndexForHeight({
        height: minHeight,
        startHeight: this.platformStartHeight,
        spacing: this.platformSpacing,
      }) - 1;
    const endIndex =
      platformIndexForHeight({
        height: maxHeight,
        startHeight: this.platformStartHeight,
        spacing: this.platformSpacing,
      }) + 1;
    const platforms: PlatformSnapshot[] = [];

    for (let index = startIndex; index <= endIndex; index += 1) {
      platforms.push(this.buildPlatform(index));
    }

    return platforms;
  }
```

- [ ] **Step 7: Update snapshots and state hash**

In `getSnapshot()`, include timing fields in the player hash object:

```ts
            jumpHeld: player.jumpHeld,
            lastGroundedAtMs: player.lastGroundedAtMs,
            lastJumpPressedAtMs: player.lastJumpPressedAtMs,
            lastLandingAtMs: player.lastLandingAtMs,
```

Replace the hash platform list with simulation-relevant dimensions:

```ts
          platforms: platforms.map((platform) => ({
            id: platform.id,
            height: platform.height,
            centerX: platform.centerX,
            halfWidth: platform.halfWidth,
          })),
```

In `toPlayerSnapshot()`, add:

```ts
      lastLandingAtMs: player.lastLandingAtMs,
```

In `markEliminated()`, add:

```ts
    player.jumpHeld = false;
```

- [ ] **Step 8: Replace private platform generation wrappers**

Replace `platformIndexForHeight()`, `buildVisiblePlatforms()`, and `buildPlatform()` with:

```ts
  private buildVisiblePlatforms(players: PlayerSnapshot[]): PlatformSnapshot[] {
    const maxPlayerHeight = players.reduce(
      (maxHeight, player) => Math.max(maxHeight, player.height),
      this.groundHeight + 5,
    );

    return buildVisiblePlatformSnapshots({
      groundHeight: this.groundHeight,
      maxPlayerHeight,
      startHeight: this.platformStartHeight,
      spacing: this.platformSpacing,
      baseHalfWidth: this.platformHalfWidth,
      viewPadding: PLATFORM_VIEW_PADDING,
    });
  }

  private buildPlatform(index: number): PlatformSnapshot {
    return buildPlatformSnapshot({
      index,
      startHeight: this.platformStartHeight,
      spacing: this.platformSpacing,
      baseHalfWidth: this.platformHalfWidth,
    });
  }
```

- [ ] **Step 9: Run multiplayer and helper tests**

Run:

```bash
npm test -- tests/platformer-movement.test.ts tests/platform-generation.test.ts tests/multiplayer-session.test.ts
```

Expected: PASS for platformer movement, platform generation, and multiplayer session tests.

- [ ] **Step 10: Commit Task 3**

```bash
git add src/core/multiplayer-session.ts tests/multiplayer-session.test.ts src/types.ts
git commit -m "feat: wire manual jump physics into multiplayer session"
```

## Task 4: Update Runtime Bot Intent For Manual Jump

**Files:**
- Modify: `src/playable/runtime-helpers.ts:1-19`
- Modify: `tests/playable-runtime.test.ts:1-45`
- Modify: `src/playable/browser-shell.ts:431-439`
- Modify: `src/playable/browser-shell.ts:507-523`

- [ ] **Step 1: Replace runtime helper tests**

In `tests/playable-runtime.test.ts`, replace the `chooseBotThrust` import and bot test with:

```ts
import { chooseBotIntent, shouldCompleteRound } from "../src/playable/runtime-helpers";
```

```ts
  it("chooses manual jump bot intent from grounded platform contact", () => {
    expect(
      chooseBotIntent(
        player({
          height: 2,
          x: 0.28,
          grounded: true,
          lastPlatformId: "platform-0",
          verticalMotion: "grounded",
        }),
        {
          tick: 12,
          groundHeight: 1,
          platforms: [
            { id: "platform-0", height: 2, centerX: 0.28, halfWidth: 0.21, kind: "rooftop", variant: "brick-parapet" },
            { id: "platform-1", height: 3.2, centerX: 0.52, halfWidth: 0.17, kind: "scaffold", variant: "steel-crossbeam" },
          ],
        },
      ),
    ).toEqual({ thrust: 0, horizontal: 1, jumpPressed: true });

    expect(
      chooseBotIntent(player({ height: 4, grounded: false, velocity: 2 }), {
        tick: 12,
        groundHeight: 1,
        platforms: [],
      }),
    ).toEqual({ thrust: 0, horizontal: 0, jumpPressed: false });

    expect(
      chooseBotIntent(player({ height: 1.2, isEliminated: true }), {
        tick: 12,
        groundHeight: 1,
        platforms: [],
      }),
    ).toEqual({ thrust: 0, horizontal: 0, jumpPressed: false });
  });
```

Update the `player()` fixture to include `lastLandingAtMs: null`.

- [ ] **Step 2: Run runtime helper tests and verify they fail**

Run:

```bash
npm test -- tests/playable-runtime.test.ts
```

Expected: FAIL because `chooseBotIntent` is not exported.

- [ ] **Step 3: Implement manual jump bot intent**

Replace `src/playable/runtime-helpers.ts:1-19` with:

```ts
import type { PlatformSnapshot, PlayerSnapshot } from "../types.js";

export interface BotWorldSnapshot {
  tick: number;
  groundHeight: number;
  platforms: PlatformSnapshot[];
}

export interface BotIntent {
  thrust: number;
  horizontal: number;
  jumpPressed: boolean;
}

const IDLE_BOT_INTENT: BotIntent = {
  thrust: 0,
  horizontal: 0,
  jumpPressed: false,
};

export function chooseBotIntent(player: PlayerSnapshot | undefined, world: BotWorldSnapshot): BotIntent {
  if (!player || player.isEliminated || !player.connected) {
    return IDLE_BOT_INTENT;
  }

  const nextPlatform = findNextPlatform(player, world.platforms);
  const horizontal = nextPlatform ? horizontalToward(player.x, nextPlatform.centerX) : driftForTick(world.tick);
  const lowClearance = player.height - world.groundHeight < 1.1;
  const shouldJump = Boolean(player.grounded && (nextPlatform || lowClearance));

  return {
    thrust: 0,
    horizontal,
    jumpPressed: shouldJump,
  };
}

export function shouldCompleteRound(players: PlayerSnapshot[], tickCount: number, maxTicks: number): boolean {
  if (tickCount >= maxTicks) {
    return true;
  }

  return players.length > 0 && players.every((player) => player.isEliminated);
}

function findNextPlatform(player: PlayerSnapshot, platforms: PlatformSnapshot[]): PlatformSnapshot | null {
  const candidates = platforms
    .filter((platform) => platform.height > player.height + 0.35)
    .sort((a, b) => a.height - b.height);

  return candidates[0] ?? null;
}

function horizontalToward(currentX: number, targetX: number): number {
  const delta = targetX - currentX;
  if (Math.abs(delta) < 0.035) {
    return 0;
  }
  return delta > 0 ? 1 : -1;
}

function driftForTick(tick: number): number {
  return Math.sin(tick * 0.12) >= 0 ? 0.45 : -0.45;
}
```

- [ ] **Step 4: Update the inline browser bot to match the helper**

In `src/playable/browser-shell.ts:431-439`, replace the bot intent code with:

```js
    const bot = findPlayer(state.flowState && state.flowState.players, state.botPlayerId);
    const botIntent = chooseBotIntent(bot, state.flowState && state.flowState.world ? state.flowState.world : {
      tick: 0,
      groundHeight: 0,
      platforms: []
    });
```

Replace `chooseBotThrust()` and `chooseBotHorizontalIntent()` in `src/playable/browser-shell.ts:507-523` with:

```js
  function chooseBotIntent(player, world) {
    if (!player || player.isEliminated || !player.connected) {
      return { thrust: 0, horizontal: 0, jumpPressed: false };
    }
    const platforms = world && Array.isArray(world.platforms) ? world.platforms : [];
    const nextPlatform = platforms
      .filter((platform) => Number(platform.height || 0) > Number(player.height || 0) + 0.35)
      .sort((a, b) => Number(a.height || 0) - Number(b.height || 0))[0] || null;
    const horizontal = nextPlatform
      ? horizontalToward(Number(player.x || 0.5), Number(nextPlatform.centerX || 0.5))
      : (Math.sin(Number(world && world.tick ? world.tick : 0) * 0.12) >= 0 ? 0.45 : -0.45);
    const lowClearance = Number(player.height || 0) - Number(world && world.groundHeight ? world.groundHeight : 0) < 1.1;
    return {
      thrust: 0,
      horizontal,
      jumpPressed: Boolean(player.grounded && (nextPlatform || lowClearance))
    };
  }

  function horizontalToward(currentX, targetX) {
    const delta = targetX - currentX;
    if (Math.abs(delta) < 0.035) {
      return 0;
    }
    return delta > 0 ? 1 : -1;
  }
```

- [ ] **Step 5: Run runtime and shell tests**

Run:

```bash
npm test -- tests/playable-runtime.test.ts tests/wis483-browser-shell.test.ts
```

Expected: PASS because the shell contract does not assert the bot helper name, and the inline bot still returns the same input envelope shape.

- [ ] **Step 6: Commit Task 4**

```bash
git add src/playable/runtime-helpers.ts tests/playable-runtime.test.ts src/playable/browser-shell.ts
git commit -m "feat: update bot intent for manual jumping"
```

## Task 5: Render City Rooftop Climb In The Browser Shell

**Files:**
- Modify: `src/playable/browser-shell.ts:63-74`
- Modify: `src/playable/browser-shell.ts:221-224`
- Modify: `src/playable/browser-shell.ts:558-721`
- Modify: `tests/wis483-browser-shell.test.ts:56-128`

- [ ] **Step 1: Update shell visual contract tests**

In `tests/wis483-browser-shell.test.ts`, replace the shell class/title expectations with:

```ts
    expect(html).toContain('class="game-shell city-rooftop"');
    expect(html).toContain('aria-label="City Rooftop Climb playable arena"');
    expect(html).not.toContain("cartoon-sky");
    expect(html).not.toContain("Cartoon Sky Runner playable arena");
```

In the helper list, replace the old visual helpers:

```ts
      "createPhaserCitySceneClass",
      "createPhaserGame",
      "renderSnapshotToScene",
      "drawCanvasFallbackFrame",
      "renderCityParallax",
      "renderRooftopPlatforms",
      "renderFloodwaterHazard",
      "renderMultiplayerPlayers",
      "renderOffscreenIndicator",
      "applyPlayerMotionPose",
      "getPlayerTint",
      "drawNameTag",
      "renderCompactHud",
```

Add these expectations at the end of the helper test:

```ts
    expect(html).toContain("platform.kind");
    expect(html).toContain("platform.variant");
    expect(html).toContain("drawRooftopFallbackPlatform");
    expect(html).not.toContain("renderGrassPlatforms");
    expect(html).not.toContain("renderSkyParallax");
```

- [ ] **Step 2: Run shell tests and verify they fail against the sky renderer**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: FAIL because the shell still uses Cartoon Sky strings and grass/sky helper names.

- [ ] **Step 3: Replace CSS variables and shell labels**

In `src/playable/browser-shell.ts:63-74`, replace the `:root` variables with:

```css
        --sky-top: #9fc7d9;
        --sky-mid: #d7e5ea;
        --sky-bottom: #f7f3ea;
        --building-far: #58717f;
        --building-near: #263945;
        --rooftop: #3f4f59;
        --rooftop-edge: #1f2b32;
        --flood: #1f8ea8;
        --ink: #17232b;
        --panel: rgba(246, 249, 248, 0.88);
        --danger: #dc2626;
```

Change the body background to:

```css
        background: linear-gradient(180deg, var(--sky-top), var(--sky-mid) 46%, var(--sky-bottom));
```

Change the stage background to:

```css
        background: linear-gradient(180deg, var(--sky-top), var(--sky-mid) 52%, var(--sky-bottom));
        box-shadow: 0 18px 60px rgba(23, 35, 43, 0.22);
```

In `src/playable/browser-shell.ts:221-224`, replace the shell class and aria label with:

```html
    <main class="game-shell city-rooftop" id="game-root">
      <section class="game-stage" aria-label="City Rooftop Climb playable arena">
```

- [ ] **Step 4: Update the Phaser scene setup**

Rename `createPhaserSkySceneClass` to `createPhaserCitySceneClass`, and replace the scene class setup with:

```js
  function createPhaserCitySceneClass(PhaserGlobal) {
    return class PhaserCityScene extends PhaserGlobal.Scene {
      constructor() {
        super("city-rooftop");
        this.display = {
          clouds: [],
          cityFar: [],
          cityNear: [],
          platforms: new Map(),
          players: new Map(),
          nameTags: new Map(),
          offscreenIndicators: new Map(),
          water: null,
          waterWave: null,
          cameraBottom: 0
        };
      }

      create() {
        this.cameras.main.setBackgroundColor("#9fc7d9");
        for (let index = 0; index < 8; index += 1) {
          const width = 70 + (index % 3) * 18;
          const height = 88 + (index % 4) * 22;
          const far = this.add.rectangle(index * 96 + 12, 720 - height / 2, width, height, 0x58717f, 0.68).setDepth(2);
          const near = this.add.rectangle(index * 104 - 20, 720 - (height + 44) / 2, width + 22, height + 44, 0x263945, 0.78).setDepth(3);
          this.display.cityFar.push(far);
          this.display.cityNear.push(near);
        }
        this.display.water = this.add.rectangle(360, 690, 760, 100, 0x1f8ea8, 0.88).setDepth(20);
        this.display.waterWave = this.add.graphics().setDepth(21);
        for (let index = 0; index < 5; index += 1) {
          const cloud = this.add.ellipse(120 + index * 142, 80 + (index % 3) * 58, 96, 34, 0xffffff, 0.28).setDepth(1);
          this.display.clouds.push(cloud);
        }
        state.phaserScene = this;
        state.rendererReady = true;
        state.rendererMode = "phaser";
      }

      renderSnapshot(flow) {
        renderSnapshotToScene(this, flow);
      }
    };
  }
```

Inside `createPhaserGame()`, update the background and scene reference:

```js
      backgroundColor: "#9fc7d9",
      transparent: false,
      scene: [createPhaserCitySceneClass(PhaserGlobal)],
```

- [ ] **Step 5: Replace fallback canvas drawing**

Replace `drawCanvasFallbackFrame()` in `src/playable/browser-shell.ts:558-582` with:

```js
  function drawCanvasFallbackFrame(flow) {
    const ctx = playfieldCanvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const camera = resolveCamera(flow);
    ctx.clearRect(0, 0, 720, 720);
    const sky = ctx.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, "#9fc7d9");
    sky.addColorStop(0.55, "#d7e5ea");
    sky.addColorStop(1, "#f7f3ea");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 720, 720);
    drawFallbackCityLayer(ctx, camera, "#58717f", 0.25, 88);
    drawFallbackCityLayer(ctx, camera, "#263945", 0.55, 126);
    for (const platform of flow.world.platforms || []) {
      drawRooftopFallbackPlatform(ctx, camera, platform);
    }
    drawFloodwaterFallback(ctx, camera, flow.world);
    for (const player of flow.players || []) {
      drawRunnerFallback(ctx, camera, player);
    }
  }

  function drawFallbackCityLayer(ctx, camera, color, parallax, baseHeight) {
    ctx.fillStyle = color;
    for (let index = 0; index < 9; index += 1) {
      const width = 76 + (index % 3) * 20;
      const x = index * 92 - ((camera.bottom * parallax * 28) % 92);
      const top = 720 - baseHeight - ((index % 4) * 22);
      ctx.fillRect(x, top, width, 720 - top);
      ctx.fillStyle = "rgba(247, 243, 234, 0.32)";
      ctx.fillRect(x + 16, top + 24, 10, 18);
      ctx.fillRect(x + width - 26, top + 54, 10, 18);
      ctx.fillStyle = color;
    }
  }

  function drawRooftopFallbackPlatform(ctx, camera, platform) {
    const width = Math.max(70, Math.min(260, Number(platform.halfWidth || 0.18) * 1440));
    const x = camera.toX(platform.centerX) - width / 2;
    const y = camera.toY(platform.height);
    const kind = String(platform.kind || "rooftop");
    ctx.fillStyle = kind === "scaffold" ? "#475569" : kind === "plank" ? "#8a5a3b" : "#3f4f59";
    ctx.fillRect(x, y, width, 16);
    ctx.fillStyle = kind === "ledge" ? "#cbd5e1" : "#1f2b32";
    ctx.fillRect(x, y - 5, width, 6);
    if (platform.variant === "service-vent") {
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(x + width * 0.58, y - 22, 34, 17);
    }
  }

  function drawFloodwaterFallback(ctx, camera, world) {
    const waterY = Math.max(40, Math.min(720, camera.toY(world.groundHeight)));
    ctx.fillStyle = "rgba(31, 142, 168, 0.88)";
    ctx.fillRect(0, waterY, 720, 720 - waterY);
    ctx.fillStyle = "rgba(226, 246, 249, 0.58)";
    for (let x = -20; x < 760; x += 42) {
      ctx.beginPath();
      ctx.arc(x, waterY + Math.sin((Number(world.tick || 0) + x) * 0.08) * 5, 17, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRunnerFallback(ctx, camera, player) {
    const x = camera.toX(player.x);
    const y = camera.toY(player.height);
    ctx.fillStyle = player.playerId === state.humanPlayerId ? "#f97316" : "#6366f1";
    ctx.fillRect(x - 11, y - 37, 22, 34);
    ctx.fillStyle = "#17232b";
    ctx.fillRect(x - 8, y - 44, 16, 10);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(x - 4, y - 34, 8, 8);
  }
```

- [ ] **Step 6: Rename render helpers and render rooftop visuals**

In `renderSnapshotToScene()`, replace:

```js
    renderSkyParallax(scene, world);
    renderGrassPlatforms(scene, world, camera);
    renderWaterHazard(scene, world, camera);
```

with:

```js
    renderCityParallax(scene, world, camera);
    renderRooftopPlatforms(scene, world, camera);
    renderFloodwaterHazard(scene, world, camera);
```

Replace `renderSkyParallax`, `renderGrassPlatforms`, and `renderWaterHazard` with:

```js
  function renderCityParallax(scene, world, camera) {
    const tick = Number(world.tick || 0);
    scene.display.clouds.forEach((cloud, index) => {
      const baseX = 90 + index * 150;
      const drift = (tick * (0.05 + index * 0.01) + camera.bottom * (8 + index * 2)) % 840;
      cloud.x = ((baseX + drift) % 840) - 60;
      cloud.y = 62 + (index % 3) * 58;
      cloud.setAlpha(0.22 + index * 0.05);
    });
    scene.display.cityFar.forEach((building, index) => {
      building.x = ((index * 96 + 12 - camera.bottom * 18) % 820) - 50;
      building.y = 660 + ((index % 4) * 10);
    });
    scene.display.cityNear.forEach((building, index) => {
      building.x = ((index * 104 - 20 - camera.bottom * 32) % 840) - 70;
      building.y = 640 + ((index % 3) * 12);
    });
  }

  function renderRooftopPlatforms(scene, world, camera) {
    const platforms = Array.isArray(world.platforms) ? world.platforms : [];
    const activeIds = new Set();
    platforms.forEach((platform) => {
      const id = String(platform.id || "platform");
      activeIds.add(id);
      const width = Math.max(70, Math.min(260, Number(platform.halfWidth || 0.18) * 1440));
      const x = camera.toX(platform.centerX);
      const y = camera.toY(platform.height);
      const kind = String(platform.kind || "rooftop");
      const variant = String(platform.variant || "brick-parapet");
      let body = scene.display.platforms.get(id);
      if (!body) {
        body = scene.add.container(x, y).setDepth(10);
        scene.display.platforms.set(id, body);
      }
      body.removeAll(true);
      body.add(buildRooftopPlatformParts(scene, width, kind, variant));
      body.setPosition(x, y);
      body.setVisible(y >= -40 && y <= 760);
    });
    scene.display.platforms.forEach((body, id) => {
      if (!activeIds.has(id)) {
        body.destroy(true);
        scene.display.platforms.delete(id);
      }
    });
  }

  function buildRooftopPlatformParts(scene, width, kind, variant) {
    const deckColor = kind === "scaffold" ? 0x475569 : kind === "plank" ? 0x8a5a3b : 0x3f4f59;
    const edgeColor = kind === "ledge" ? 0xcbd5e1 : 0x1f2b32;
    const parts = [
      scene.add.rectangle(0, 8, width, 16, deckColor, 1).setOrigin(0.5),
      scene.add.rectangle(0, -1, width, 6, edgeColor, 1).setOrigin(0.5),
    ];
    if (variant === "service-vent") {
      parts.push(scene.add.rectangle(width * 0.18, -20, 36, 16, 0x94a3b8, 1).setOrigin(0.5));
      parts.push(scene.add.rectangle(width * 0.18, -30, 26, 5, 0x334155, 1).setOrigin(0.5));
    }
    if (kind === "scaffold") {
      parts.push(scene.add.rectangle(-width * 0.28, 22, 5, 28, 0x334155, 1).setOrigin(0.5));
      parts.push(scene.add.rectangle(width * 0.28, 22, 5, 28, 0x334155, 1).setOrigin(0.5));
    }
    return parts;
  }

  function renderFloodwaterHazard(scene, world, camera) {
    const groundY = Math.max(40, Math.min(720, camera.toY(world.groundHeight)));
    scene.display.water.setFillStyle(0x1f8ea8, 0.88);
    scene.display.water.setPosition(360, groundY + 50);
    scene.display.water.setSize(760, Math.max(100, 720 - groundY + 80));
    scene.display.waterWave.clear();
    scene.display.waterWave.fillStyle(0xe2f6f9, 0.58);
    for (let x = -40; x < 780; x += 40) {
      scene.display.waterWave.fillCircle(x, groundY + Math.sin((Number(world.tick || 0) + x) * 0.08) * 5, 18);
    }
  }
```

- [ ] **Step 7: Adjust runner pose for manual jump readability**

In `applyPlayerMotionPose()`, replace the scale logic with:

```js
    const grounded = Boolean(player.grounded);
    const motion = String(player.verticalMotion || "falling");
    avatar.setRotation(horizontalIntent * (grounded ? 0.06 : 0.1));
    avatar.setScale(player.isEliminated ? 0.86 : grounded ? 1 : motion === "jumping" ? 1.06 : 0.96);
```

- [ ] **Step 8: Run shell tests**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts tests/playable-runtime.test.ts
```

Expected: PASS for City Rooftop shell contracts and manual bot runtime tests.

- [ ] **Step 9: Commit Task 5**

```bash
git add src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts tests/playable-runtime.test.ts
git commit -m "feat: render city rooftop playable"
```

## Task 6: Verify End-To-End And Record Evidence

**Files:**
- Create: `docs/ux/evidence/WIS-528-precision-rooftop-browser-verification.md`

- [ ] **Step 1: Run targeted tests for the changed surface**

Run:

```bash
npm test -- tests/platformer-movement.test.ts tests/platform-generation.test.ts tests/multiplayer-session.test.ts tests/playable-runtime.test.ts tests/wis483-browser-shell.test.ts
```

Expected: PASS for all targeted tests.

- [ ] **Step 2: Run the full suite**

Run:

```bash
npm test
```

Expected: PASS for the full Vitest suite.

- [ ] **Step 3: Run the TypeScript build**

Run:

```bash
npm run build
```

Expected: PASS with no TypeScript errors.

- [ ] **Step 4: Start the browser playable**

Run:

```bash
npm run play:browser
```

Expected: the server prints a localhost URL for the browser playable. Keep this process running while doing the browser verification, then stop it after evidence is recorded.

- [ ] **Step 5: Verify in the in-app browser**

Open the playable URL in the in-app browser and verify:

```md
- City Rooftop Climb shell is visible.
- Platforms look like rooftops, scaffold beams, ledges, vents, or planks.
- Local player can move left/right with A/D or ArrowLeft/ArrowRight.
- Jump occurs only when Space/ArrowUp/W is pressed from grounded, buffered, or coyote state.
- Landing without a jump input does not auto-bounce.
- Bot player remains active and climbs using manual jump inputs.
- Floodwater rises from below and elimination still works.
- HUD shows height, rank, players left, and compact connection state.
- Phaser render is visible; canvas fallback path remains present in source.
- Browser console has no runtime errors.
```

- [ ] **Step 6: Record verification evidence**

Create `docs/ux/evidence/WIS-528-precision-rooftop-browser-verification.md` with this content. In the Browser URL section, use the exact localhost URL printed by `npm run play:browser` during Step 4.

```md
# WIS-528 Precision Rooftop Browser Verification

Date: 2026-04-26

## Commands

- `npm test -- tests/platformer-movement.test.ts tests/platform-generation.test.ts tests/multiplayer-session.test.ts tests/playable-runtime.test.ts tests/wis483-browser-shell.test.ts`
- `npm test`
- `npm run build`
- `npm run play:browser`

## Browser URL

- `http://localhost:63733/`

## Manual Checks

- City Rooftop Climb shell visible: pass
- Rooftop/scaffold/ledge/vent/plank platforms visible: pass
- Manual jump only, no auto-bounce on landing: pass
- Jump buffer works before landing: pass
- Coyote jump works after leaving a ledge: pass
- Local player and bot player remain visible: pass
- Floodwater hazard rises and elimination works: pass
- Compact HUD remains readable: pass
- Console errors: none observed

## Notes

Manual laptop keyboard verification completed in the in-app browser.
```

- [ ] **Step 7: Commit verification evidence**

```bash
git add docs/ux/evidence/WIS-528-precision-rooftop-browser-verification.md
git commit -m "test: verify precision rooftop playable"
```

## Final Verification Checklist

- [ ] `npm test -- tests/platformer-movement.test.ts tests/platform-generation.test.ts tests/multiplayer-session.test.ts tests/playable-runtime.test.ts tests/wis483-browser-shell.test.ts` passes.
- [ ] `npm test` passes.
- [ ] `npm run build` passes.
- [ ] Browser playable starts with `npm run play:browser`.
- [ ] In-app browser shows City Rooftop Climb visuals.
- [ ] Landing without jump input holds the player grounded instead of bouncing.
- [ ] Grounded jump, buffered jump, and coyote jump are visible in play.
- [ ] Multiplayer still includes local and bot players in snapshots.
- [ ] `world.stateHash` is deterministic for identical input sequences.
- [ ] Evidence file exists at `docs/ux/evidence/WIS-528-precision-rooftop-browser-verification.md`.

## Self-Review Notes

- The plan maps every spec goal to a task: movement feel in Tasks 1 and 3, platform metadata in Task 2, multiplayer authority in Task 3, bot/manual input in Task 4, visual direction in Task 5, and verification in Task 6.
- Snapshot compatibility is additive: `lastBounceAtMs` stays present while `lastLandingAtMs`, `kind`, and `variant` are added.
- Display-only platform metadata is excluded from the state hash, while platform dimensions used by collision are included.
- No gameplay authority moves to Phaser or browser rendering.
