import {
  PHASER_RUN_CONFIG,
  buildInitialRunPlatformSpecs,
  computePlayerSpawnCenterY,
} from "./phaser-run-config.js";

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
  const initialPlatforms = buildInitialRunPlatformSpecs(PHASER_RUN_CONFIG);
  const playerSpawn = {
    centerX: PHASER_RUN_CONFIG.worldWidthPx / 2,
    centerY: computePlayerSpawnCenterY(PHASER_RUN_CONFIG, initialPlatforms[0]),
  };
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
    runPhysics: PHASER_RUN_CONFIG,
    initialPlatforms,
    playerSpawn,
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

      .score-strip {
        display: flex;
        gap: 8px;
        align-items: center;
        font-size: 13px;
        font-weight: 700;
      }

      .score-strip span {
        border-radius: 999px;
        padding: 3px 8px;
        background: rgba(255, 255, 255, 0.72);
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
    </style>
  </head>
  <body>
    <main class="game-shell cartoon-sky" id="game-root">
      <section class="game-stage" aria-label="Cartoon Sky Runner playable arena">
        <canvas id="playfield-canvas" width="${PLAYFIELD_CANVAS_WIDTH}" height="${PLAYFIELD_CANVAS_HEIGHT}" aria-label="Gameplay arena"></canvas>
        <div class="hud-overlay" id="hud-overlay" aria-live="polite">
          <span id="hud-height">Height --</span>
          <span class="score-strip" aria-label="Run scores">
            <span id="hud-current-score">Score --</span>
            <span id="hud-best-score">Best --</span>
          </span>
          <span id="hud-rank">Rank --</span>
          <span id="hud-players-left">Players --</span>
        </div>
        <aside id="lobby-leaderboard" class="lobby-leaderboard" aria-label="Live lobby leaderboard"></aside>
        <div class="connection-overlay" id="connection-overlay">Connecting...</div>
        <div class="playfield-overlay" id="playfield-overlay">Waiting for run start...</div>
      </section>

      <section class="control-state-strip" id="control-state-strip" aria-label="Keyboard control state">
        <span class="key-chip" id="key-left" aria-label="Left control">A</span>
        <span class="key-chip" id="key-jump" aria-label="Jump control">Up</span>
        <span class="key-chip" id="key-right" aria-label="Right control">D</span>
      </section>

      <section class="match-overlay" id="elim-overlay" hidden>
        <h2>Run ended</h2>
        <p id="elim-copy">You can restart immediately.</p>
      </section>

      <section class="match-overlay" id="results-overlay" hidden>
        <h2>Run Complete</h2>
        <p id="final-placement">Score: --</p>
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

  function createPhaserRunSceneClass(PhaserGlobal) {
    return class PhaserRunScene extends PhaserGlobal.Scene {
      constructor() {
        super("precision-run");
        this.display = {
          clouds: [],
          cityFar: [],
          cityNear: [],
          platforms: [],
          platformsGroup: null,
          player: null,
          water: null,
          waterWave: null
        };
        this.localRun = {
          startedAtMs: Date.now(),
          lastGroundedAtMs: 0,
          lastJumpPressedAtMs: null,
          bestHeightPx: 0,
          lastReportedScore: -1,
          lastReportedAtMs: 0,
          dead: false
        };
      }

      create() {
        const runConfig = config.runPhysics || {};
        this.cameras.main.setBackgroundColor("#68c7ff");
        this.physics.world.setBounds(0, -20000, runConfig.worldWidthPx || 720, 20720);
        if (this.physics.world.setFPS) {
          this.physics.world.setFPS(runConfig.arcadeFps || 60);
        }
        this.physics.world.gravity.y = runConfig.gravityY || 1750;

        renderCityParallax(this, { tick: 0 });
        this.display.platformsGroup = this.physics.add.staticGroup();
        buildInitialRunPlatforms(this);
        this.display.water = this.add.rectangle(360, 690, 760, 100, 0x0284c7, 0.88).setDepth(20);
        this.display.waterWave = this.add.graphics().setDepth(21);

        const spawn = config.playerSpawn || {};
        const player = this.add.rectangle(
          Number(spawn.centerX) || 360,
          Number(spawn.centerY) || 628,
          runConfig.playerWidthPx || 34,
          runConfig.playerHeightPx || 46,
          0xf97316
        ).setDepth(31);
        this.physics.add.existing(player);
        player.body.setCollideWorldBounds(true);
        player.body.setMaxVelocity(runConfig.maxVelocityX || 330, runConfig.maxFallVelocityY || 980);
        player.body.setDragX(runConfig.horizontalDragX || 2200);
        this.display.player = player;
        this.physics.add.collider(player, this.display.platformsGroup, () => {
          this.localRun.lastGroundedAtMs = performance.now();
        });

        this.localRun.startedAtMs = Date.now();
        this.localRun.lastGroundedAtMs = performance.now();
        state.phaserScene = this;
        state.rendererReady = true;
        state.rendererMode = "phaser";
      }

      update(time) {
        applyRunControls(this, time);
        updateRunCameraAndScore(this, time);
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
      scene: [createPhaserRunSceneClass(PhaserGlobal)],
      physics: {
        default: "arcade",
        arcade: {
          debug: false,
          fixedStep: true,
          fps: Number(config.runPhysics && config.runPhysics.arcadeFps) || 60
        }
      }
    });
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
        render();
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
      render();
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

  function resolveDirectionalIntent(controlState) {
    const horizontalConflict = controlState.keyboardLeftActive && controlState.keyboardRightActive;
    const horizontal = controlState.keyboardLeftActive === controlState.keyboardRightActive ? 0 : controlState.keyboardLeftActive ? -1 : 1;
    const jumpPressed = controlState.keyboardJumpActive;
    const thrust = controlState.keyboardDropActive ? -0.5 : jumpPressed && (horizontal !== 0 || horizontalConflict) ? 0 : jumpPressed ? 1 : 0;
    return { thrust, horizontal, jumpPressed };
  }

  function buildInitialRunPlatforms(scene) {
    const runConfig = config.runPhysics || {};
    const fallbackPlatforms = [
      {
        centerX: 360,
        centerY: 660,
        width: Number(runConfig.platformWidthPx) || 150,
        height: Number(runConfig.platformHeightPx) || 18
      }
    ];
    const platformSpecs = Array.isArray(config.initialPlatforms) && config.initialPlatforms.length > 0
      ? config.initialPlatforms
      : fallbackPlatforms;
    for (const spec of platformSpecs) {
      const platform = scene.add.rectangle(spec.centerX, spec.centerY, spec.width, spec.height, 0x15803d).setDepth(10);
      scene.physics.add.existing(platform, true);
      scene.display.platforms.push(platform);
      scene.display.platformsGroup.add(platform);
    }
    scene.display.platformsGroup.refresh();
  }

  function applyRunControls(scene, time) {
    const player = scene.display.player;
    const body = player && player.body;
    if (!body || scene.localRun.dead) {
      return;
    }
    const runConfig = config.runPhysics || {};
    const intent = resolveDirectionalIntent(state.controls);
    if (intent.horizontal !== 0) {
      body.setAccelerationX(intent.horizontal * (runConfig.horizontalAccelerationX || 2600));
    } else {
      body.setAccelerationX(0);
    }

    const grounded = Boolean(body.blocked.down || body.touching.down);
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
      body.setVelocityY(runConfig.jumpVelocityY || -940);
      scene.localRun.lastJumpPressedAtMs = null;
    }
  }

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

  function render() {
    const flow = state.flowState;
    if (flow) {
      drawSpriteFrame(flow);
      renderCompactHud(flow);
      phaseLine.textContent = "Phase: " + flow.phase;
      loopChip.textContent = "Loop: " + (state.running ? "active" : "stopped");
      playfieldOverlay.textContent = "Score loop | renderer " + state.rendererMode;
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
    ctx.clearRect(0, 0, 720, 720);
    const sky = ctx.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, "#68c7ff");
    sky.addColorStop(1, "#f2fbff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 720, 720);
    ctx.fillStyle = "#15803d";
    ctx.fillRect(285, 660, 150, 18);
    ctx.fillStyle = "#48c774";
    ctx.fillRect(285, 650, 150, 12);
    const entry = getLocalLeaderboardEntry(flow);
    ctx.fillStyle = "#f97316";
    ctx.fillRect(343, 606, 34, 46);
    ctx.fillStyle = "#123047";
    ctx.font = "700 18px Arial";
    ctx.fillText("Score " + (entry ? entry.currentScore : 0), 24, 42);
  }

  function renderSnapshotToScene(scene, flow) {
    renderCityParallax(scene, flow && flow.world ? flow.world : { tick: 0 });
    renderRooftopPlatforms(scene);
    renderFloodwaterHazard(scene);
    renderLocalRunner(scene);
    renderLobbyLeaderboard(flow);
  }

  function renderCityParallax(scene, world) {
    if (scene.display.clouds.length === 0) {
      for (let index = 0; index < 6; index += 1) {
        const cloud = scene.add.ellipse(120 + index * 130, 80 + (index % 3) * 58, 96, 34, 0xffffff, 0.5).setDepth(1);
        scene.display.clouds.push(cloud);
      }
    }
    const tick = Number(world.tick || 0);
    scene.display.clouds.forEach((cloud, index) => {
      cloud.x = ((100 + index * 140 + tick * (0.12 + index * 0.02)) % 840) - 60;
    });
  }

  function renderRooftopPlatforms(scene) {
    scene.display.platforms.forEach((platform) => {
      platform.setFillStyle(0x15803d, 1);
    });
  }

  function renderFloodwaterHazard(scene) {
    if (!scene.display.water || !scene.display.player) {
      return;
    }
    const waterY = scene.cameras.main.scrollY + 700;
    scene.display.water.setPosition(360, waterY + 50);
    scene.display.water.setSize(760, 120);
    scene.display.waterWave.clear();
    scene.display.waterWave.fillStyle(0x7dd3fc, 0.78);
    for (let x = -40; x < 780; x += 40) {
      scene.display.waterWave.fillCircle(x, waterY + Math.sin((performance.now() + x) * 0.008) * 4, 18);
    }
  }

  function renderLocalRunner(scene) {
    if (!scene.display.player) {
      return;
    }
    scene.display.player.rotation = Number(scene.display.player.body.velocity.x || 0) / 2400;
  }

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

  function renderCompactHud(flow) {
    const entry = getLocalLeaderboardEntry(flow);
    document.getElementById("hud-height").textContent = "Height " + (entry ? entry.currentScore : 0);
    document.getElementById("hud-current-score").textContent = "Score " + (entry ? entry.currentScore : 0);
    document.getElementById("hud-best-score").textContent = "Best " + (entry ? entry.bestScore : 0);
    document.getElementById("hud-rank").textContent = "Rank " + (entry ? "#" + entry.rank : "--");
    document.getElementById("hud-players-left").textContent = "Players " + ((flow && flow.lobbyLeaderboard && flow.lobbyLeaderboard.entries.length) || 1);
    renderLobbyLeaderboard(flow);
    connectionOverlay.textContent = state.errorMessage ? "Connection issue" : "Room " + state.roomId;
  }

  function getLocalLeaderboardEntry(flow) {
    const entries = flow && flow.lobbyLeaderboard && Array.isArray(flow.lobbyLeaderboard.entries)
      ? flow.lobbyLeaderboard.entries
      : [];
    return entries.find((entry) => entry.playerId === state.humanPlayerId) || null;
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

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }
})();`;
