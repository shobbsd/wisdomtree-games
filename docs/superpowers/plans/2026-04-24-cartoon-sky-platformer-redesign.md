# Cartoon Sky Platformer Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current debug-styled browser playable with a Phaser-rendered Cartoon Sky Runner surface while preserving the existing multiplayer room/session model.

**Architecture:** The server/session/transport layer remains authoritative. The browser shell loads Phaser, mounts a `PhaserSkyScene` into the existing playable page, sends the same input envelope, and renders world snapshots as display-only sprites, shapes, HUD text, and overlays. The existing canvas renderer remains as a fallback only when Phaser is unavailable.

**Tech Stack:** TypeScript, Vitest, Node HTTP server, Phaser 3, existing `MultiplayerSession`, existing `HttpRoomTransport`, in-app browser verification.

---

## File Structure

- Modify `package.json` and `package-lock.json`: add the `phaser` runtime dependency.
- Modify `src/playable/browser-playable.ts`: serve the installed Phaser browser bundle at `/vendor/phaser.min.js`.
- Modify `src/playable/browser-shell.ts`: load Phaser, remove mobile/touch presentation from the playable surface, mount the Phaser scene, keep keyboard input and transport logic, and keep the current canvas drawing as fallback.
- Modify `tests/wis483-browser-shell.test.ts`: update shell contracts for laptop-only controls, Phaser loading, Cartoon Sky visual hooks, and multiplayer rendering hooks.
- Create `docs/ux/evidence/WIS-527-cartoon-sky-browser-verification.md`: record manual browser verification after implementation.

## Task 1: Add Phaser As A Served Runtime Asset

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src/playable/browser-playable.ts`
- Modify: `src/playable/browser-shell.ts`
- Test: `tests/wis483-browser-shell.test.ts`

- [ ] **Step 1: Write the failing shell contract test**

Add this assertion block to the existing `renders shell html with desktop + mobile controls and config payload` test in `tests/wis483-browser-shell.test.ts`, then rename that test to `renders shell html with Phaser runtime and laptop controls`.

```ts
expect(html).toContain('id="phaser-runtime"');
expect(html).toContain('src="/vendor/phaser.min.js"');
expect(html).toContain('"renderer":{"engine":"phaser","vendorPath":"/vendor/phaser.min.js"}');
expect(html).toContain("createPhaserGame");
expect(html).toContain("window.Phaser");
```

- [ ] **Step 2: Run the failing test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: FAIL because the generated HTML does not load Phaser and the config payload does not include `renderer`.

- [ ] **Step 3: Install Phaser**

Run:

```bash
npm install phaser --save
```

Expected: `package.json` has a `dependencies.phaser` entry and `package-lock.json` records the installed package.

- [ ] **Step 4: Serve the Phaser browser bundle**

In `src/playable/browser-playable.ts`, change the first import and add a vendor asset constant:

```ts
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

const PHASER_VENDOR_PATH = new URL("../../node_modules/phaser/dist/phaser.min.js", import.meta.url);
```

Add this route before the root HTML route in `handleShellRequest`:

```ts
if (method === "GET" && url.pathname === "/vendor/phaser.min.js") {
  void servePhaserVendor(response);
  return;
}
```

Add this helper near `respondJson`:

```ts
async function servePhaserVendor(response: ServerResponse): Promise<void> {
  try {
    const script = await readFile(PHASER_VENDOR_PATH);
    response.statusCode = 200;
    response.setHeader("content-type", "application/javascript; charset=utf-8");
    response.setHeader("cache-control", "public, max-age=3600");
    response.end(script);
  } catch {
    respondJson(response, 503, { error: "phaser_vendor_unavailable" });
  }
}
```

- [ ] **Step 5: Add Phaser config and script tag**

In `src/playable/browser-shell.ts`, add the renderer payload field inside `renderBrowserPlayableHtml`:

```ts
renderer: {
  engine: "phaser",
  vendorPath: "/vendor/phaser.min.js",
},
```

Add the script tag before the inline playable client script:

```html
<script id="phaser-runtime" src="/vendor/phaser.min.js"></script>
```

- [ ] **Step 6: Run the targeted test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: PASS for the new Phaser runtime assertions.

- [ ] **Step 7: Commit Task 1**

```bash
git add package.json package-lock.json src/playable/browser-playable.ts src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts
git commit -m "feat: serve phaser for browser playable"
```

## Task 2: Convert The Shell To Laptop-Only Canvas-First Presentation

**Files:**
- Modify: `src/playable/browser-shell.ts`
- Test: `tests/wis483-browser-shell.test.ts`

- [ ] **Step 1: Replace the mobile/surface contract test**

In `tests/wis483-browser-shell.test.ts`, replace the touch/surface assertions in the renamed shell test with these assertions:

```ts
expect(html).toContain('class="game-shell cartoon-sky"');
expect(html).toContain('id="game-root"');
expect(html).toContain('id="hud-overlay"');
expect(html).toContain('id="connection-overlay"');
expect(html).toContain('id="control-state-strip"');
expect(html).not.toContain('id="touch-controls"');
expect(html).not.toContain('data-surface-pref="mobile"');
expect(html).not.toContain("Auto Surface");
expect(html).toContain('id="key-left"');
expect(html).toContain('id="key-right"');
expect(html).toContain('id="key-jump"');
expect(html).not.toContain("A / D steer");
expect(html).not.toContain("Space / Up jump");
```

- [ ] **Step 2: Run the failing test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: FAIL because the current page still renders mobile controls, surface toggles, and the panel-heavy shell.

- [ ] **Step 3: Replace the top-level HTML structure**

In `renderBrowserPlayableHtml`, replace the `<body>` opening and `<main>` structure with a canvas-first shell:

```html
<body>
  <main class="game-shell cartoon-sky" id="game-root">
    <section class="game-stage" aria-label="Cartoon Sky Runner playable arena">
      <canvas
        id="playfield-canvas"
        width="${PLAYFIELD_CANVAS_WIDTH}"
        height="${PLAYFIELD_CANVAS_HEIGHT}"
        aria-label="Gameplay arena"
      ></canvas>
      <div class="hud-overlay" id="hud-overlay" aria-live="polite">
        <span id="hud-height">Height --</span>
        <span id="hud-rank">Rank --</span>
        <span id="hud-players-left">Players --</span>
      </div>
      <div class="connection-overlay" id="connection-overlay">Connecting...</div>
      <div class="playfield-overlay" id="playfield-overlay">Waiting for first tick...</div>
    </section>

    <section class="control-state-strip" id="control-state-strip" aria-label="Keyboard control state">
      <span class="key-chip" id="key-left" aria-label="Left control">A</span>
      <span class="key-chip" id="key-jump" aria-label="Jump control">Up</span>
      <span class="key-chip" id="key-right" aria-label="Right control">D</span>
    </section>

    <section class="match-overlay" id="elim-panel" hidden>
      <h2 id="elim-headline">Run ended</h2>
      <p id="elim-helper">You can spectate or review results.</p>
      <p id="elim-cause">Cause: waiting</p>
      <p id="elim-countdown">Respawn: --</p>
      <p id="elim-next-action">Next action: --</p>
      <p id="elim-state">Waiting for elimination state.</p>
      <div class="action-row" id="elim-actions"></div>
      <p class="action-note" id="elim-outcome"></p>
    </section>

    <section class="match-overlay" id="results-panel" hidden>
      <h2>Match Complete</h2>
      <p id="final-placement">Final Placement: --</p>
      <p id="results-status">Waiting for results lifecycle...</p>
      <p id="results-guidance">Choose your next step.</p>
      <div class="action-row" id="results-actions">
        <button type="button" class="action-btn primary" data-results-action="REPLAY_MATCH">Play Again</button>
        <button type="button" class="action-btn" data-results-action="BACK_TO_LOBBY">Back to Lobby</button>
        <button type="button" class="action-btn" data-results-action="EXIT_TO_MENU">Exit to Menu</button>
      </div>
      <button type="button" class="action-btn" id="results-ack" hidden>OK</button>
      <p class="action-note" id="results-outcome"></p>
    </section>

    <section class="dev-status" aria-label="Development status">
      <span id="status-line">Booting browser shell...</span>
      <span id="phase-line">Phase: waiting</span>
      <span id="loop-chip">Loop: idle</span>
      <span id="error-box">No transport errors.</span>
    </section>
  </main>
```

- [ ] **Step 4: Replace the CSS with Cartoon Sky layout tokens**

Replace the old panel/table/surface CSS in `browser-shell.ts` with:

```css
:root {
  color-scheme: light;
  --sky-top: #68c7ff;
  --sky-mid: #b9eaff;
  --sky-bottom: #f2fbff;
  --grass: #48c774;
  --grass-dark: #15803d;
  --water: #0284c7;
  --water-light: #7dd3fc;
  --ink: #123047;
  --muted-ink: #446273;
  --panel: rgba(255, 255, 255, 0.86);
  --danger: #ef4444;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;
  overflow: hidden;
  color: var(--ink);
  font-family: "Inter", "Avenir Next", "Segoe UI", sans-serif;
  background: linear-gradient(180deg, var(--sky-top), var(--sky-mid) 44%, var(--sky-bottom));
}

.game-shell {
  min-height: 100vh;
  display: grid;
  grid-template-rows: 1fr auto auto;
  gap: 10px;
  padding: 12px;
}

.game-stage {
  position: relative;
  min-height: min(760px, calc(100vh - 96px));
  overflow: hidden;
  border: 2px solid rgba(18, 48, 71, 0.14);
  border-radius: 8px;
  background: linear-gradient(180deg, var(--sky-top), var(--sky-mid) 52%, var(--sky-bottom));
  box-shadow: 0 18px 60px rgba(2, 80, 125, 0.22);
}

#playfield-canvas {
  display: block;
  width: 100%;
  height: 100%;
  min-height: min(760px, calc(100vh - 96px));
}

.hud-overlay,
.connection-overlay,
.playfield-overlay,
.control-state-strip,
.match-overlay,
.dev-status {
  border: 1px solid rgba(18, 48, 71, 0.12);
  background: var(--panel);
  box-shadow: 0 8px 24px rgba(14, 72, 104, 0.16);
}

.hud-overlay {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  z-index: 4;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  font-weight: 800;
}

.connection-overlay,
.playfield-overlay {
  position: absolute;
  z-index: 4;
  left: 12px;
  padding: 7px 10px;
  border-radius: 8px;
  font-size: 0.85rem;
  font-weight: 700;
}

.connection-overlay {
  bottom: 12px;
}

.playfield-overlay {
  bottom: 52px;
}

.control-state-strip,
.dev-status {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 0.86rem;
  font-weight: 700;
}

.control-state-strip span,
.dev-status span {
  border-radius: 999px;
  padding: 4px 9px;
  background: rgba(255, 255, 255, 0.7);
}

.match-overlay {
  position: fixed;
  z-index: 10;
  inset: auto 16px 16px 16px;
  max-width: 520px;
  margin: 0 auto;
  padding: 16px;
  border-radius: 8px;
}

.match-overlay[hidden] {
  display: none;
}

.action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.action-btn {
  border: 1px solid rgba(18, 48, 71, 0.16);
  border-radius: 8px;
  background: #fff;
  color: var(--ink);
  font: inherit;
  font-weight: 800;
  padding: 8px 10px;
  cursor: pointer;
}

.action-btn.primary {
  background: var(--grass);
  color: white;
}
```

- [ ] **Step 5: Remove mobile-only DOM bindings**

In `BROWSER_PLAYABLE_CLIENT_SCRIPT`, remove references to `surfaceChip`, `objectiveRibbon`, `objectiveIcon`, `objectiveCopy`, `objectiveProgress`, `risingCopy`, `liveStandings`, `finalStandings`, `globalStandings`, `hudScore`, `hudSurvival`, `hudGroundSpeed`, `controlHintDock`, `hintLift`, `hintDrop`, `hintLeft`, `hintRight`, `surfaceButtons`, and `touchButtons` when those elements no longer exist. Add bindings for `keyLeft`, `keyRight`, and `keyJump`. Keep `resolveDirectionalIntent`, keyboard controls, elimination actions, results actions, and transport functions.

- [ ] **Step 6: Run the targeted test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: PASS for laptop-only shell assertions.

- [ ] **Step 7: Commit Task 2**

```bash
git add src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts
git commit -m "feat: simplify browser playable shell"
```

## Task 3: Mount A Phaser Scene With Canvas Fallback

**Files:**
- Modify: `src/playable/browser-shell.ts`
- Test: `tests/wis483-browser-shell.test.ts`

- [ ] **Step 1: Add a failing Phaser scene contract test**

Add a test named `renders Phaser scene hooks without changing multiplayer transport names`:

```ts
it("renders Phaser scene hooks without changing multiplayer transport names", () => {
  const html = renderBrowserPlayableHtml({
    title: "WIS-527 Browser Playable",
    roomId: "wis-527-room",
    transportBaseUrl: "http://127.0.0.1:9777",
    tickMs: 120,
    maxTicks: 220,
  });

  expect(html).toContain("class PhaserSkyScene extends Phaser.Scene");
  expect(html).toContain("createPhaserGame");
  expect(html).toContain("renderSnapshotToScene");
  expect(html).toContain("drawCanvasFallbackFrame");
  expect(html).toContain("/v1/rooms/");
  expect(html).toContain("/input");
  expect(html).toContain("/advance");
  expect(html).toContain("/flow-state");
});
```

- [ ] **Step 2: Run the failing test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: FAIL because the Phaser scene class and renderer hooks do not exist.

- [ ] **Step 3: Add renderer state**

In the browser client `state` object, add:

```js
phaserGame: null,
phaserScene: null,
rendererReady: false,
rendererMode: "canvas-fallback",
```

- [ ] **Step 4: Create the Phaser scene**

Add this class inside `BROWSER_PLAYABLE_CLIENT_SCRIPT`, before `bootstrap`:

```js
class PhaserSkyScene extends Phaser.Scene {
  constructor() {
    super("cartoon-sky");
    this.display = {
      clouds: [],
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
    this.cameras.main.setBackgroundColor("#68c7ff");
    this.display.water = this.add.rectangle(360, 690, 760, 100, 0x0284c7, 0.88).setDepth(20);
    this.display.waterWave = this.add.graphics().setDepth(21);
    for (let index = 0; index < 6; index += 1) {
      const cloud = this.add.ellipse(120 + index * 130, 80 + (index % 3) * 58, 96, 34, 0xffffff, 0.55).setDepth(1);
      this.display.clouds.push(cloud);
    }
    state.phaserScene = this;
    state.rendererReady = true;
    state.rendererMode = "phaser";
  }

  renderSnapshot(flow) {
    renderSnapshotToScene(this, flow);
  }
}
```

- [ ] **Step 5: Create the Phaser game**

Add this helper before `loadSprites`:

```js
function createPhaserGame() {
  if (state.phaserGame || !window.Phaser || !playfieldCanvas) {
    return;
  }

  state.phaserGame = new window.Phaser.Game({
    type: window.Phaser.CANVAS,
    canvas: playfieldCanvas,
    width: Number(config.playfield && config.playfield.width) || 720,
    height: Number(config.playfield && config.playfield.height) || 720,
    backgroundColor: "#68c7ff",
    transparent: false,
    scene: [PhaserSkyScene],
    physics: {
      default: "arcade",
      arcade: { debug: false }
    }
  });
}
```

Call `createPhaserGame()` at the start of `bootstrap`, before sprite loading:

```js
createPhaserGame();
```

- [ ] **Step 6: Route frame rendering through Phaser when ready**

Rename the current `drawSpriteFrame(flow)` function to `drawCanvasFallbackFrame(flow)`.

Add this new `drawSpriteFrame` wrapper:

```js
function drawSpriteFrame(flow) {
  if (state.rendererReady && state.phaserScene && typeof state.phaserScene.renderSnapshot === "function") {
    state.phaserScene.renderSnapshot(flow);
    return;
  }

  drawCanvasFallbackFrame(flow);
}
```

- [ ] **Step 7: Run the targeted test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: PASS for Phaser scene hook assertions.

- [ ] **Step 8: Commit Task 3**

```bash
git add src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts
git commit -m "feat: mount phaser playable scene"
```

## Task 4: Render Cartoon Sky Multiplayer Snapshots In Phaser

**Files:**
- Modify: `src/playable/browser-shell.ts`
- Test: `tests/wis483-browser-shell.test.ts`

- [ ] **Step 1: Add a failing visual renderer contract test**

Add a test named `renders Cartoon Sky Phaser drawing helpers`:

```ts
it("renders Cartoon Sky Phaser drawing helpers", () => {
  const html = renderBrowserPlayableHtml({
    title: "WIS-527 Browser Playable",
    roomId: "wis-527-room",
    transportBaseUrl: "http://127.0.0.1:9777",
    tickMs: 120,
    maxTicks: 220,
  });

  expect(html).toContain("renderSkyParallax");
  expect(html).toContain("renderGrassPlatforms");
  expect(html).toContain("renderWaterHazard");
  expect(html).toContain("renderMultiplayerPlayers");
  expect(html).toContain("renderOffscreenIndicator");
  expect(html).toContain("applyPlayerMotionPose");
  expect(html).toContain("getPlayerTint");
  expect(html).toContain("drawNameTag");
  expect(html).toContain("lastPlatformId");
});
```

- [ ] **Step 2: Run the failing test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: FAIL because the Cartoon Sky renderer helpers do not exist.

- [ ] **Step 3: Add world-to-screen helpers**

Add these helpers near the existing canvas coordinate helpers:

```js
function resolveCamera(flow) {
  const world = flow && flow.world ? flow.world : { groundHeight: 0 };
  const players = flow && Array.isArray(flow.players) ? flow.players : [];
  const humanPlayer = findPlayer(players, state.humanPlayerId) || players[0] || null;
  const anchorHeight = humanPlayer ? Number(humanPlayer.height || 0) : 0;
  const groundHeight = Number(world.groundHeight || 0);
  const cameraRange = 7.2;
  const cameraBottom = Math.max(0, groundHeight - 0.45, anchorHeight - cameraRange * 0.58);

  return {
    bottom: cameraBottom,
    range: cameraRange,
    toY(heightUnits) {
      const normalized = (Number(heightUnits || 0) - cameraBottom) / cameraRange;
      return 720 - Math.max(0, Math.min(1, normalized)) * 720;
    },
    toX(centerX) {
      return clampNumber(Number(centerX ?? 0.5), 0.04, 0.96) * 720;
    }
  };
}
```

- [ ] **Step 4: Add Phaser snapshot renderer**

Add these functions inside `BROWSER_PLAYABLE_CLIENT_SCRIPT`:

```js
function renderSnapshotToScene(scene, flow) {
  const world = flow && flow.world ? flow.world : { tick: 0, groundHeight: 0, groundRiseSpeed: 0, platforms: [] };
  const players = flow && Array.isArray(flow.players) ? flow.players : [];
  const camera = resolveCamera(flow);

  renderSkyParallax(scene, world);
  renderGrassPlatforms(scene, world, camera);
  renderWaterHazard(scene, world, camera);
  renderMultiplayerPlayers(scene, players, camera);
}

function renderSkyParallax(scene, world) {
  const tick = Number(world.tick || 0);
  scene.display.clouds.forEach((cloud, index) => {
    const baseX = 100 + index * 140;
    const drift = (tick * (0.12 + index * 0.02)) % 820;
    cloud.x = ((baseX + drift) % 840) - 60;
    cloud.y = 70 + (index % 3) * 60;
  });
}

function renderGrassPlatforms(scene, world, camera) {
  const platforms = Array.isArray(world.platforms) ? world.platforms : [];
  const activeIds = new Set();

  platforms.forEach((platform) => {
    const id = String(platform.id || "platform");
    activeIds.add(id);
    const width = Math.max(70, Math.min(260, Number(platform.halfWidth || 0.18) * 1440));
    const x = camera.toX(platform.centerX);
    const y = camera.toY(platform.height);
    let body = scene.display.platforms.get(id);

    if (!body) {
      body = scene.add.container(x, y).setDepth(10);
      const shadow = scene.add.rectangle(0, 8, width, 16, 0x15803d, 1).setOrigin(0.5);
      const grass = scene.add.rectangle(0, 0, width, 16, 0x48c774, 1).setOrigin(0.5);
      body.add([shadow, grass]);
      scene.display.platforms.set(id, body);
    }

    body.setPosition(x, y);
    body.each((child) => {
      if (child.setSize) {
        child.width = width;
      }
    });
    body.setVisible(y >= -30 && y <= 750);
  });

  scene.display.platforms.forEach((body, id) => {
    if (!activeIds.has(id)) {
      body.destroy(true);
      scene.display.platforms.delete(id);
    }
  });
}

function renderWaterHazard(scene, world, camera) {
  const groundY = Math.max(40, Math.min(720, camera.toY(world.groundHeight)));
  scene.display.water.setPosition(360, groundY + 50);
  scene.display.water.setSize(760, Math.max(100, 720 - groundY + 80));
  scene.display.waterWave.clear();
  scene.display.waterWave.fillStyle(0x7dd3fc, 0.78);
  for (let x = -40; x < 780; x += 40) {
    scene.display.waterWave.fillCircle(x, groundY + Math.sin((Number(world.tick || 0) + x) * 0.08) * 4, 18);
  }
}

function renderMultiplayerPlayers(scene, players, camera) {
  const activeIds = new Set();
  players.forEach((player) => {
    const playerId = String(player.playerId);
    activeIds.add(playerId);
    const x = camera.toX(player.x);
    const y = camera.toY(player.height) - 24;
    const tint = getPlayerTint(playerId, playerId === state.humanPlayerId);
    let avatar = scene.display.players.get(playerId);
    let nameTag = scene.display.nameTags.get(playerId);
    let indicator = scene.display.offscreenIndicators.get(playerId);

    if (!avatar) {
      avatar = scene.add.container(x, y).setDepth(playerId === state.humanPlayerId ? 31 : 30);
      const body = scene.add.rectangle(0, 0, 34, 42, tint.body, 1).setOrigin(0.5);
      const face = scene.add.rectangle(0, -4, 20, 12, 0xffffff, 0.9).setOrigin(0.5);
      avatar.add([body, face]);
      scene.display.players.set(playerId, avatar);
      nameTag = drawNameTag(scene, playerId === state.humanPlayerId ? "YOU" : playerId);
      scene.display.nameTags.set(playerId, nameTag);
      indicator = scene.add.triangle(0, 0, 0, 16, 18, 8, 0, 0, tint.body, 0.86).setDepth(39);
      scene.display.offscreenIndicators.set(playerId, indicator);
    }

    avatar.setPosition(x, y);
    avatar.setAlpha(player.isEliminated ? 0.4 : 1);
    applyPlayerMotionPose(avatar, player);
    nameTag.setPosition(x, y - 34);
    nameTag.setVisible(y >= -60 && y <= 780);
    renderOffscreenIndicator(indicator, player, x, y);
  });

  scene.display.players.forEach((avatar, playerId) => {
    if (!activeIds.has(playerId)) {
      avatar.destroy(true);
      scene.display.players.delete(playerId);
    }
  });
  scene.display.nameTags.forEach((nameTag, playerId) => {
    if (!activeIds.has(playerId)) {
      nameTag.destroy(true);
      scene.display.nameTags.delete(playerId);
    }
  });
  scene.display.offscreenIndicators.forEach((indicator, playerId) => {
    if (!activeIds.has(playerId)) {
      indicator.destroy();
      scene.display.offscreenIndicators.delete(playerId);
    }
  });
}

function applyPlayerMotionPose(avatar, player) {
  const horizontalIntent = Number(player.horizontalIntent || 0);
  const onPlatform = Boolean(player.lastPlatformId) || Boolean(player.grounded);
  const motion = String(player.verticalMotion || "falling");
  avatar.setRotation(horizontalIntent * 0.08);
  avatar.setScale(player.isEliminated ? 0.86 : onPlatform ? 1.04 : motion === "jumping" ? 1.08 : 0.98);
}

function renderOffscreenIndicator(indicator, player, x, y) {
  const offTop = y < -20;
  const offBottom = y > 740;
  indicator.setVisible(!player.isEliminated && (offTop || offBottom));
  indicator.setPosition(Math.max(24, Math.min(696, x)), offTop ? 20 : 700);
  indicator.setRotation(offTop ? 0 : Math.PI);
}

function getPlayerTint(playerId, isHuman) {
  if (isHuman) {
    return { body: 0xf97316 };
  }
  const palette = [0x8b5cf6, 0x06b6d4, 0xeab308, 0xef4444];
  const index = String(playerId).split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % palette.length;
  return { body: palette[index] };
}

function drawNameTag(scene, label) {
  const tag = scene.add.container(0, 0).setDepth(40);
  const bg = scene.add.rectangle(0, 0, 46, 18, 0xffffff, 0.86).setOrigin(0.5);
  const text = scene.add.text(0, -1, String(label).slice(0, 8), {
    fontFamily: "Arial",
    fontSize: "10px",
    color: "#123047",
    fontStyle: "bold"
  }).setOrigin(0.5);
  tag.add([bg, text]);
  return tag;
}
```

- [ ] **Step 5: Run the targeted test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: PASS for Cartoon Sky renderer helper assertions.

- [ ] **Step 6: Commit Task 4**

```bash
git add src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts
git commit -m "feat: render cartoon sky multiplayer scene"
```

## Task 5: Preserve Multiplayer Input And Compact HUD Behavior

**Files:**
- Modify: `src/playable/browser-shell.ts`
- Test: `tests/wis483-browser-shell.test.ts`

- [ ] **Step 1: Update directional intent tests for jumpPressed**

In the keyboard intent test, update expected objects:

```ts
expect(resolveDirectionalControlIntent(controlState({ keyboardLiftActive: true }))).toEqual({
  thrust: 1,
  horizontal: 0,
  jumpPressed: true,
});
expect(resolveDirectionalControlIntent(controlState({ keyboardRightActive: true }))).toEqual({
  thrust: 0,
  horizontal: 1,
  jumpPressed: false,
});
expect(resolveDirectionalControlIntent(controlState())).toEqual({
  thrust: 0,
  horizontal: 0,
  jumpPressed: false,
});
```

Add this assertion to the shell contract test:

```ts
expect(html).toContain("jumpPressed: humanIntent.jumpPressed");
expect(html).toContain("renderCompactHud");
expect(html).toContain("connection-overlay");
```

- [ ] **Step 2: Run the failing test**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts
```

Expected: FAIL because the exported TypeScript helper does not expose `jumpPressed` and the inline script still derives jump from thrust in the request body.

- [ ] **Step 3: Add jumpPressed to the exported helper type**

In `src/playable/browser-shell.ts`, change `BrowserDirectionalControlIntent`:

```ts
export interface BrowserDirectionalControlIntent {
  thrust: number;
  horizontal: number;
  jumpPressed: boolean;
}
```

Update every return in `resolveDirectionalControlIntent`:

```ts
return { thrust: 1, horizontal: 0, jumpPressed: true };
return { thrust: -0.5, horizontal: 0, jumpPressed: false };
return { thrust: 0, horizontal: -1, jumpPressed: false };
return { thrust: 0, horizontal: 1, jumpPressed: false };
return { thrust: 0, horizontal: 0, jumpPressed: false };
```

For the keyboard branch:

```ts
return { thrust, horizontal, jumpPressed: thrust >= 0.95 };
```

- [ ] **Step 4: Update inline browser input**

Update the inline `resolveDirectionalIntent` function so every return includes `jumpPressed`. Update the input post body:

```js
jumpPressed: humanIntent.jumpPressed,
```

Update the bot intent object:

```js
const botIntent = {
  thrust: botThrust,
  horizontal: chooseBotHorizontalIntent(state.flowState.world.tick, state.botPlayerId),
  jumpPressed: botThrust >= 0.95
};
```

Update the bot input post body:

```js
jumpPressed: botIntent.jumpPressed,
```

- [ ] **Step 5: Add compact HUD renderer**

Add this helper and call it from `render()` after `drawSpriteFrame(flow)`:

```js
function renderCompactHud(flow) {
  const players = flow && Array.isArray(flow.players) ? flow.players : [];
  const human = findPlayer(players, state.humanPlayerId);
  const alivePlayers = players.filter((player) => !player.isEliminated).length;
  const hud = flow && flow.hud && flow.hud.byPlayerId ? flow.hud.byPlayerId[state.humanPlayerId] : null;
  const rank = hud && hud.rank && hud.rank.current ? "#" + hud.rank.current : "--";
  const height = human ? Math.max(0, Number(human.height || 0)).toFixed(1) + "m" : "--";

  document.getElementById("hud-height").textContent = "Height " + height;
  document.getElementById("hud-rank").textContent = "Rank " + rank;
  document.getElementById("hud-players-left").textContent = "Players " + alivePlayers + "/" + players.length;
  connectionOverlay.textContent = state.errorMessage ? "Connection issue" : "Room " + state.roomId;
}
```

Add the element binding near other DOM bindings:

```js
const connectionOverlay = document.getElementById("connection-overlay");
```

- [ ] **Step 6: Run targeted tests**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts tests/playable-runtime.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit Task 5**

```bash
git add src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts tests/playable-runtime.test.ts
git commit -m "feat: preserve multiplayer input in phaser shell"
```

## Task 6: Build, Run, And Browser-Verify The Playable

**Files:**
- Create: `docs/ux/evidence/WIS-527-cartoon-sky-browser-verification.md`
- Modify: `src/playable/browser-shell.ts` only if verification finds a concrete rendering bug
- Modify: `tests/wis483-browser-shell.test.ts` only if verification exposes a missing contract

- [ ] **Step 1: Run targeted tests**

Run:

```bash
npm test -- tests/wis483-browser-shell.test.ts tests/multiplayer-session.test.ts tests/playable-runtime.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run the full suite**

Run:

```bash
npm test
```

Expected: PASS.

- [ ] **Step 3: Build**

Run:

```bash
npm run build
```

Expected: PASS.

- [ ] **Step 4: Start the browser playable**

Run:

```bash
npm run play:browser
```

Expected output includes:

```text
Browser playable shell live at http://127.0.0.1:
Transport API at http://127.0.0.1:
Desktop controls:
```

- [ ] **Step 5: Verify in the in-app browser**

Open the printed browser playable URL. Verify the visible screen has:

```text
Bright blue sky background
Cloud parallax elements
Green platforms
Orange local player
At least one differently colored bot player
Rising blue water hazard
Compact HUD with height, rank, and players left
Compact control-state strip visible without explanatory shortcut copy
No mobile touch pad
No table-heavy debug layout around the game surface
```

- [ ] **Step 6: Record verification evidence**

Create `docs/ux/evidence/WIS-527-cartoon-sky-browser-verification.md`:

```md
# WIS-527 Cartoon Sky Browser Verification

Date: 2026-04-24

## Commands

- `npm test -- tests/wis483-browser-shell.test.ts tests/multiplayer-session.test.ts tests/playable-runtime.test.ts`
- `npm test`
- `npm run build`
- `npm run play:browser`

## Browser Check

- Playable URL:
- Phaser renderer visible: yes
- Bright sky background: yes
- Green platforms visible: yes
- Local player visible: yes
- Bot player visible: yes
- Rising water hazard visible: yes
- Compact HUD visible: yes
- Compact control-state strip visible: yes
- Mobile touch pad absent: yes
- Multiplayer transport still active: yes

## Notes

The Phaser renderer is display-only. The multiplayer session and HTTP transport remain authoritative for input, world snapshots, eliminations, and results.
```

- [ ] **Step 7: Commit Task 6**

```bash
git add docs/ux/evidence/WIS-527-cartoon-sky-browser-verification.md src/playable/browser-shell.ts tests/wis483-browser-shell.test.ts
git commit -m "test: verify cartoon sky playable"
```
