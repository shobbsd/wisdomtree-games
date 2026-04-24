export interface BrowserControlState {
  keyboardLeftActive: boolean;
  keyboardRightActive: boolean;
  keyboardJumpActive: boolean;
  keyboardDropActive: boolean;
}

export interface BrowserDirectionalControlIntent {
  thrust: number;
  horizontal: number;
  jumpPressed: boolean;
}

export interface BrowserPlayableHtmlOptions {
  title: string;
  roomId: string;
  transportBaseUrl: string;
  tickMs: number;
  maxTicks: number;
}

const PLAYFIELD_CANVAS_WIDTH = 720;
const PLAYFIELD_CANVAS_HEIGHT = 720;

export function resolveDirectionalControlIntent(state: BrowserControlState): BrowserDirectionalControlIntent {
  const horizontalConflict = state.keyboardLeftActive && state.keyboardRightActive;
  const horizontal = state.keyboardLeftActive === state.keyboardRightActive ? 0 : state.keyboardLeftActive ? -1 : 1;
  const jumpPressed = state.keyboardJumpActive;
  const thrust = state.keyboardDropActive ? -0.5 : jumpPressed && (horizontal !== 0 || horizontalConflict) ? 0 : jumpPressed ? 1 : 0;

  return {
    thrust,
    horizontal,
    jumpPressed,
  };
}

export function renderBrowserPlayableHtml(options: BrowserPlayableHtmlOptions): string {
  const payload = JSON.stringify({
    renderer: {
      engine: "phaser",
      vendorPath: "/vendor/phaser.min.js",
    },
    roomId: options.roomId,
    transportBaseUrl: options.transportBaseUrl,
    tickMs: options.tickMs,
    maxTicks: options.maxTicks,
    humanPlayerId: "you",
    botPlayerId: "bot",
    playfield: {
      width: PLAYFIELD_CANVAS_WIDTH,
      height: PLAYFIELD_CANVAS_HEIGHT,
    },
  }).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(options.title)}</title>
    <style>
      :root {
        color-scheme: light;
        --sky-top: #68c7ff;
        --sky-mid: #b9eaff;
        --sky-bottom: #f2fbff;
        --grass: #48c774;
        --grass-dark: #15803d;
        --water: #0284c7;
        --ink: #123047;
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
        font-family: Inter, "Avenir Next", "Segoe UI", sans-serif;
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
        z-index: 4;
        top: 12px;
        left: 12px;
        right: 12px;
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
        font-weight: 800;
      }

      .key-chip,
      .dev-status span {
        min-width: 34px;
        border-radius: 999px;
        padding: 4px 9px;
        text-align: center;
        background: rgba(255, 255, 255, 0.72);
      }

      .key-chip.is-active {
        color: white;
        background: var(--grass);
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
        color: white;
        background: var(--grass);
      }
    </style>
  </head>
  <body>
    <main class="game-shell cartoon-sky" id="game-root">
      <section class="game-stage" aria-label="Cartoon Sky Runner playable arena">
        <canvas id="playfield-canvas" width="${PLAYFIELD_CANVAS_WIDTH}" height="${PLAYFIELD_CANVAS_HEIGHT}" aria-label="Gameplay arena"></canvas>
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

      <section class="match-overlay" id="elim-overlay" hidden>
        <h2>Run ended</h2>
        <p id="elim-copy">You can keep watching the room or restart after results.</p>
      </section>

      <section class="match-overlay" id="results-overlay" hidden>
        <h2>Match Complete</h2>
        <p id="final-placement">Final Placement: --</p>
        <div class="action-row">
          <button type="button" class="action-btn primary" id="replay-button">Play Again</button>
        </div>
      </section>

      <section class="dev-status" aria-label="Development status">
        <span id="status-line">Booting browser shell...</span>
        <span id="phase-line">Phase: waiting</span>
        <span id="loop-chip">Loop: idle</span>
        <span id="error-box">No transport errors.</span>
      </section>
    </main>
    <script id="phaser-runtime" src="/vendor/phaser.min.js"></script>
    <script>
      window.__BROWSER_PLAYABLE_CONFIG__ = ${payload};
    </script>
    <script>
${BROWSER_PLAYABLE_CLIENT_SCRIPT}
    </script>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const BROWSER_PLAYABLE_CLIENT_SCRIPT = String.raw`(() => {
  const config = window.__BROWSER_PLAYABLE_CONFIG__;
  if (!config) {
    return;
  }

  const state = {
    roomId: config.roomId + "-" + Date.now().toString(36),
    humanPlayerId: config.humanPlayerId || "you",
    botPlayerId: config.botPlayerId || "bot",
    sequences: {},
    controls: {
      keyboardLeftActive: false,
      keyboardRightActive: false,
      keyboardJumpActive: false,
      keyboardDropActive: false
    },
    flowState: null,
    phaserGame: null,
    phaserScene: null,
    rendererReady: false,
    rendererMode: "canvas-fallback",
    running: true,
    tickInFlight: false,
    loopHandle: null,
    errorMessage: null
  };

  const playfieldCanvas = document.getElementById("playfield-canvas");
  const connectionOverlay = document.getElementById("connection-overlay");
  const playfieldOverlay = document.getElementById("playfield-overlay");
  const statusLine = document.getElementById("status-line");
  const phaseLine = document.getElementById("phase-line");
  const loopChip = document.getElementById("loop-chip");
  const errorBox = document.getElementById("error-box");
  const keyLeft = document.getElementById("key-left");
  const keyRight = document.getElementById("key-right");
  const keyJump = document.getElementById("key-jump");
  const resultsOverlay = document.getElementById("results-overlay");
  const finalPlacement = document.getElementById("final-placement");
  const replayButton = document.getElementById("replay-button");

  function createPhaserSkySceneClass(PhaserGlobal) {
    return class PhaserSkyScene extends PhaserGlobal.Scene {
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
    };
  }

  bindKeyboardControls();
  replayButton.addEventListener("click", () => {
    window.location.reload();
  });

  void bootstrap().catch((error) => {
    state.running = false;
    setError("bootstrap_failed: " + getErrorMessage(error));
    render();
  });

  async function bootstrap() {
    statusLine.textContent = "Creating room...";
    createPhaserGame();
    await postJson(config.transportBaseUrl + "/v1/rooms", { roomId: state.roomId, nowMs: Date.now() });
    await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/players", {
      playerId: state.humanPlayerId,
      spawnHeight: 4.8,
      spawnX: 0.48,
      nowMs: Date.now()
    });
    await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/players", {
      playerId: state.botPlayerId,
      spawnHeight: 5,
      spawnX: 0.62,
      nowMs: Date.now()
    });
    state.sequences[state.humanPlayerId] = 0;
    state.sequences[state.botPlayerId] = 0;
    state.flowState = await getFlowState();
    statusLine.textContent = "Room live.";
    render();
    startLoop();
  }

  function createPhaserGame() {
    const PhaserGlobal = window.Phaser;
    if (state.phaserGame || !PhaserGlobal || !PhaserGlobal.Scene || !playfieldCanvas) {
      state.rendererMode = "canvas-fallback";
      return;
    }

    state.phaserGame = new PhaserGlobal.Game({
      type: PhaserGlobal.CANVAS,
      canvas: playfieldCanvas,
      width: Number(config.playfield && config.playfield.width) || 720,
      height: Number(config.playfield && config.playfield.height) || 720,
      backgroundColor: "#68c7ff",
      transparent: false,
      scene: [createPhaserSkySceneClass(PhaserGlobal)],
      physics: {
        default: "arcade",
        arcade: { debug: false }
      }
    });
  }

  function startLoop() {
    state.running = true;
    state.loopHandle = window.setInterval(() => {
      if (state.tickInFlight || !state.running) {
        return;
      }
      state.tickInFlight = true;
      void runTick().catch((error) => {
        state.running = false;
        setError("tick_failed: " + getErrorMessage(error));
      }).finally(() => {
        state.tickInFlight = false;
        render();
      });
    }, Number(config.tickMs) || 120);
  }

  async function runTick() {
    const humanIntent = resolveDirectionalIntent(state.controls);
    const bot = findPlayer(state.flowState && state.flowState.players, state.botPlayerId);
    const botThrust = chooseBotThrust(bot, state.flowState && state.flowState.world ? state.flowState.world.groundHeight : 0);
    const botIntent = {
      thrust: botThrust,
      horizontal: chooseBotHorizontalIntent(state.flowState && state.flowState.world ? state.flowState.world.tick : 0),
      jumpPressed: botThrust >= 0.95
    };

    await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/input", {
      playerId: state.humanPlayerId,
      sequence: nextSequence(state.humanPlayerId),
      thrust: humanIntent.thrust,
      horizontal: humanIntent.horizontal,
      jumpPressed: humanIntent.jumpPressed,
      nowMs: Date.now()
    });
    await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/input", {
      playerId: state.botPlayerId,
      sequence: nextSequence(state.botPlayerId),
      thrust: botIntent.thrust,
      horizontal: botIntent.horizontal,
      jumpPressed: botIntent.jumpPressed,
      nowMs: Date.now()
    });
    await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/advance", {
      deltaMs: Number(config.tickMs) || 120,
      nowMs: Date.now()
    });
    state.flowState = await getFlowState();

    if (shouldComplete(state.flowState, Number(config.maxTicks) || 220)) {
      state.running = false;
      window.clearInterval(state.loopHandle);
      await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/complete", {
        recordedAt: Date.now()
      });
      resultsOverlay.hidden = false;
    }
  }

  async function getFlowState() {
    const response = await fetch(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/flow-state");
    if (!response.ok) {
      throw new Error("flow_state_failed:" + response.status);
    }
    return response.json();
  }

  async function postJson(url, body) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload && payload.error ? payload.error : "request_failed:" + response.status);
    }
    return payload;
  }

  function nextSequence(playerId) {
    state.sequences[playerId] = (state.sequences[playerId] || 0) + 1;
    return state.sequences[playerId];
  }

  function resolveDirectionalIntent(controlState) {
    const horizontalConflict = controlState.keyboardLeftActive && controlState.keyboardRightActive;
    const horizontal = controlState.keyboardLeftActive === controlState.keyboardRightActive ? 0 : controlState.keyboardLeftActive ? -1 : 1;
    const jumpPressed = controlState.keyboardJumpActive;
    const thrust = controlState.keyboardDropActive ? -0.5 : jumpPressed && (horizontal !== 0 || horizontalConflict) ? 0 : jumpPressed ? 1 : 0;
    return { thrust, horizontal, jumpPressed };
  }

  function chooseBotThrust(player, groundHeight) {
    if (!player || player.isEliminated || !player.connected) {
      return 0;
    }
    const clearance = Number(player.height || 0) - Number(groundHeight || 0);
    if (clearance < 1 || Number(player.velocity || 0) < -0.25) {
      return 1;
    }
    if (clearance > 2.5 && Number(player.velocity || 0) > 0) {
      return -0.25;
    }
    return 0.35;
  }

  function chooseBotHorizontalIntent(tick) {
    return Math.sin(Number(tick || 0) * 0.12) >= 0 ? 0.65 : -0.65;
  }

  function shouldComplete(flow, maxTicks) {
    const players = flow && Array.isArray(flow.players) ? flow.players : [];
    const tick = flow && flow.world ? Number(flow.world.tick || 0) : 0;
    return tick >= maxTicks || (players.length > 0 && players.every((player) => player.isEliminated));
  }

  function findPlayer(players, playerId) {
    return Array.isArray(players) ? players.find((player) => player.playerId === playerId) : null;
  }

  function render() {
    const flow = state.flowState;
    if (flow) {
      drawSpriteFrame(flow);
      renderCompactHud(flow);
      phaseLine.textContent = "Phase: " + flow.phase;
      loopChip.textContent = "Loop: " + (state.running ? "active" : "stopped");
      playfieldOverlay.textContent = "Tick " + flow.world.tick + " | renderer " + state.rendererMode;
    }
    keyLeft.classList.toggle("is-active", state.controls.keyboardLeftActive);
    keyRight.classList.toggle("is-active", state.controls.keyboardRightActive);
    keyJump.classList.toggle("is-active", state.controls.keyboardJumpActive);
    errorBox.textContent = state.errorMessage || "No transport errors.";
  }

  function drawSpriteFrame(flow) {
    if (state.rendererReady && state.phaserScene && typeof state.phaserScene.renderSnapshot === "function") {
      state.phaserScene.renderSnapshot(flow);
      return;
    }
    drawCanvasFallbackFrame(flow);
  }

  function drawCanvasFallbackFrame(flow) {
    const ctx = playfieldCanvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const camera = resolveCamera(flow);
    ctx.clearRect(0, 0, 720, 720);
    const sky = ctx.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, "#68c7ff");
    sky.addColorStop(1, "#f2fbff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 720, 720);
    ctx.fillStyle = "#48c774";
    for (const platform of flow.world.platforms || []) {
      const width = Math.max(70, Math.min(260, Number(platform.halfWidth || 0.18) * 1440));
      ctx.fillRect(camera.toX(platform.centerX) - width / 2, camera.toY(platform.height), width, 16);
    }
    ctx.fillStyle = "#0284c7";
    const waterY = Math.max(40, Math.min(720, camera.toY(flow.world.groundHeight)));
    ctx.fillRect(0, waterY, 720, 720 - waterY);
    for (const player of flow.players || []) {
      ctx.fillStyle = player.playerId === state.humanPlayerId ? "#f97316" : "#8b5cf6";
      ctx.fillRect(camera.toX(player.x) - 17, camera.toY(player.height) - 44, 34, 42);
    }
  }

  function renderSnapshotToScene(scene, flow) {
    const world = flow && flow.world ? flow.world : { tick: 0, groundHeight: 0, groundRiseSpeed: 0, platforms: [] };
    const players = flow && Array.isArray(flow.players) ? flow.players : [];
    const camera = resolveCamera(flow);
    renderSkyParallax(scene, world);
    renderGrassPlatforms(scene, world, camera);
    renderWaterHazard(scene, world, camera);
    renderMultiplayerPlayers(scene, players, camera);
  }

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
        body.add([
          scene.add.rectangle(0, 8, width, 16, 0x15803d, 1).setOrigin(0.5),
          scene.add.rectangle(0, 0, width, 16, 0x48c774, 1).setOrigin(0.5)
        ]);
        scene.display.platforms.set(id, body);
      }
      body.setPosition(x, y);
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
        avatar.add([
          scene.add.rectangle(0, 0, 34, 42, tint.body, 1).setOrigin(0.5),
          scene.add.rectangle(0, -4, 20, 12, 0xffffff, 0.9).setOrigin(0.5)
        ]);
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
    tag.add([
      scene.add.rectangle(0, 0, 46, 18, 0xffffff, 0.86).setOrigin(0.5),
      scene.add.text(0, -1, String(label).slice(0, 8), {
        fontFamily: "Arial",
        fontSize: "10px",
        color: "#123047",
        fontStyle: "bold"
      }).setOrigin(0.5)
    ]);
    return tag;
  }

  function renderCompactHud(flow) {
    const players = flow && Array.isArray(flow.players) ? flow.players : [];
    const human = findPlayer(players, state.humanPlayerId);
    const alivePlayers = players.filter((player) => !player.isEliminated).length;
    const hud = flow && flow.hud && flow.hud.byPlayerId ? flow.hud.byPlayerId[state.humanPlayerId] : null;
    document.getElementById("hud-height").textContent = "Height " + (human ? Math.max(0, Number(human.height || 0)).toFixed(1) + "m" : "--");
    document.getElementById("hud-rank").textContent = "Rank " + (hud && hud.rank ? "#" + hud.rank : "--");
    document.getElementById("hud-players-left").textContent = "Players " + alivePlayers + "/" + players.length;
    connectionOverlay.textContent = state.errorMessage ? "Connection issue" : "Room " + state.roomId;
    if (flow.phase === "results" && flow.standings) {
      const placement = flow.standings.find((entry) => entry.playerId === state.humanPlayerId);
      finalPlacement.textContent = "Final Placement: " + (placement ? "#" + placement.rank : "--");
    }
  }

  function bindKeyboardControls() {
    const LEFT_KEYS = new Set(["a", "A", "ArrowLeft"]);
    const RIGHT_KEYS = new Set(["d", "D", "ArrowRight"]);
    const JUMP_KEYS = new Set([" ", "w", "W", "ArrowUp"]);
    const DROP_KEYS = new Set(["s", "S", "ArrowDown"]);
    window.addEventListener("keydown", (event) => {
      const handled = LEFT_KEYS.has(event.key) || RIGHT_KEYS.has(event.key) || JUMP_KEYS.has(event.key) || DROP_KEYS.has(event.key);
      if (!handled) {
        return;
      }
      event.preventDefault();
      state.controls.keyboardLeftActive = state.controls.keyboardLeftActive || LEFT_KEYS.has(event.key);
      state.controls.keyboardRightActive = state.controls.keyboardRightActive || RIGHT_KEYS.has(event.key);
      state.controls.keyboardJumpActive = state.controls.keyboardJumpActive || JUMP_KEYS.has(event.key);
      state.controls.keyboardDropActive = state.controls.keyboardDropActive || DROP_KEYS.has(event.key);
      render();
    });
    window.addEventListener("keyup", (event) => {
      const handled = LEFT_KEYS.has(event.key) || RIGHT_KEYS.has(event.key) || JUMP_KEYS.has(event.key) || DROP_KEYS.has(event.key);
      if (!handled) {
        return;
      }
      event.preventDefault();
      if (LEFT_KEYS.has(event.key)) state.controls.keyboardLeftActive = false;
      if (RIGHT_KEYS.has(event.key)) state.controls.keyboardRightActive = false;
      if (JUMP_KEYS.has(event.key)) state.controls.keyboardJumpActive = false;
      if (DROP_KEYS.has(event.key)) state.controls.keyboardDropActive = false;
      render();
    });
  }

  function setError(message) {
    state.errorMessage = message;
  }

  function getErrorMessage(error) {
    return error && error.message ? error.message : String(error);
  }

  function clampNumber(value, min, max) {
    if (!Number.isFinite(value)) {
      return min;
    }
    return Math.max(min, Math.min(max, value));
  }
})();`;
