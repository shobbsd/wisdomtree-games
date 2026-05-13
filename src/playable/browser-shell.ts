import {
  PHASER_CHALLENGE_ZONES,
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
const KENNEY_ASSET_BASE_PATH = "/assets/kenney/new-platformer-pack";
const KENNEY_ASSET_PACK = {
  name: "Kenney New Platformer Pack",
  license: "CC0",
  sourceUrl: "https://opengameart.org/content/new-platformer-pack",
  images: {
    backgroundClouds: `${KENNEY_ASSET_BASE_PATH}/background/background_clouds.png`,
    backgroundHills: `${KENNEY_ASSET_BASE_PATH}/background/background_color_hills.png`,
    backgroundFadeHills: `${KENNEY_ASSET_BASE_PATH}/background/background_fade_hills.png`,
    backgroundSky: `${KENNEY_ASSET_BASE_PATH}/background/background_solid_sky.png`,
    playerHit: `${KENNEY_ASSET_BASE_PATH}/player/character_green_hit.png`,
    playerIdle: `${KENNEY_ASSET_BASE_PATH}/player/character_green_idle.png`,
    playerJump: `${KENNEY_ASSET_BASE_PATH}/player/character_green_jump.png`,
    playerWalkA: `${KENNEY_ASSET_BASE_PATH}/player/character_green_walk_a.png`,
    playerWalkB: `${KENNEY_ASSET_BASE_PATH}/player/character_green_walk_b.png`,
    platformCrackedLeft: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_dirt_horizontal_left.png`,
    platformCrackedMiddle: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_dirt_horizontal_middle.png`,
    platformCrackedRight: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_dirt_horizontal_right.png`,
    platformMovingLeft: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_stone_horizontal_left.png`,
    platformMovingMiddle: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_stone_horizontal_middle.png`,
    platformMovingRight: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_stone_horizontal_right.png`,
    platformStableLeft: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_grass_horizontal_left.png`,
    platformStableMiddle: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_grass_horizontal_middle.png`,
    platformStableRight: `${KENNEY_ASSET_BASE_PATH}/terrain/terrain_grass_horizontal_right.png`,
    spring: `${KENNEY_ASSET_BASE_PATH}/terrain/spring.png`,
    springOut: `${KENNEY_ASSET_BASE_PATH}/terrain/spring_out.png`,
    hazardSpike: `${KENNEY_ASSET_BASE_PATH}/hazard/spikes.png`,
    water: `${KENNEY_ASSET_BASE_PATH}/hazard/water.png`,
    waterTop: `${KENNEY_ASSET_BASE_PATH}/hazard/water_top.png`,
  },
};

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
    challengeZones: PHASER_CHALLENGE_ZONES,
    initialPlatforms,
    playerSpawn,
    assetPack: KENNEY_ASSET_PACK,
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
        --sky-top: #57b7ff;
        --sky-mid: #ffd09a;
        --sky-bottom: #fff3bd;
        --grass: #4ade80;
        --grass-dark: #14532d;
        --water: #0369a1;
        --ink: #102334;
        --panel: rgba(255, 255, 255, 0.9);
        --panel-dark: rgba(15, 23, 42, 0.84);
        --accent: #f97316;
        --gold: #facc15;
        --danger: #ef4444;
      }

      * {
        box-sizing: border-box;
      }

      html,
      body {
        width: 100%;
        height: 100%;
      }

      body {
        margin: 0;
        height: 100dvh;
        overflow: hidden;
        color: var(--ink);
        font-family: Inter, "Avenir Next", "Segoe UI", sans-serif;
        background:
          radial-gradient(circle at 18% 18%, rgba(250, 204, 21, 0.22), transparent 24%),
          linear-gradient(180deg, #315b9b 0%, var(--sky-top) 38%, var(--sky-mid) 72%, var(--sky-bottom) 100%);
      }

      .game-shell {
        height: 100dvh;
        display: grid;
        place-items: center;
        padding: 12px;
      }

      .game-stage {
        position: relative;
        width: min(calc(100vw - 24px), calc(100dvh - 24px), 920px);
        max-height: calc(100dvh - 24px);
        aspect-ratio: 1 / 1;
        overflow: hidden;
        border: 2px solid rgba(255, 255, 255, 0.45);
        border-radius: 8px;
        background: linear-gradient(180deg, #5ebcff 0%, #9ee0ff 42%, #ffd596 100%);
        box-shadow: 0 24px 70px rgba(12, 38, 77, 0.36);
      }

      #playfield-canvas {
        display: block;
        width: 100%;
        height: 100%;
        aspect-ratio: 1 / 1;
      }

      .hud-overlay,
      .connection-overlay,
      .playfield-overlay,
      .control-state-strip,
      .lobby-overlay,
      .placement-toast,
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
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
        padding: 8px 10px;
        border-radius: 8px;
        font-size: 0.82rem;
        font-weight: 800;
      }

      .hud-overlay > span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .connection-overlay,
      .playfield-overlay {
        position: absolute;
        z-index: 4;
        padding: 7px 10px;
        border-radius: 8px;
        font-size: 0.78rem;
        font-weight: 700;
      }

      .connection-overlay {
        right: 12px;
        bottom: 12px;
        max-width: 34%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .playfield-overlay {
        left: 12px;
        bottom: 86px;
        max-width: 48%;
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

      .control-state-strip {
        position: absolute;
        z-index: 5;
        left: 50%;
        bottom: 12px;
        transform: translateX(-50%);
      }

      .dev-status {
        position: absolute;
        z-index: 4;
        left: 12px;
        bottom: 12px;
        max-width: 38%;
        justify-content: flex-start;
        font-size: 0.68rem;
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

      .lobby-overlay {
        position: absolute;
        z-index: 16;
        top: 72px;
        left: 16px;
        width: min(310px, calc(100% - 32px));
        display: grid;
        gap: 10px;
        padding: 14px;
        border-color: rgba(255, 255, 255, 0.25);
        background: var(--panel-dark);
        color: #fff;
        border-radius: 8px;
      }

      .lobby-overlay[hidden],
      .placement-toast[hidden] {
        display: none;
      }

      .lobby-overlay h1 {
        margin: 0;
        font-size: 1.25rem;
        line-height: 1.1;
      }

      .lobby-field {
        display: grid;
        gap: 4px;
        font-size: 0.74rem;
        font-weight: 800;
      }

      .lobby-field input {
        min-width: 0;
        width: 100%;
        border: 1px solid rgba(255, 255, 255, 0.22);
        border-radius: 6px;
        padding: 8px 9px;
        color: #fff;
        background: rgba(255, 255, 255, 0.12);
        font: inherit;
      }

      .lobby-field input[readonly] {
        color: rgba(255, 255, 255, 0.82);
      }

      .lobby-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        font-size: 0.75rem;
        font-weight: 800;
      }

      .lobby-meta span {
        border-radius: 999px;
        padding: 4px 8px;
        color: #102334;
        background: var(--gold);
      }

      .placement-toast {
        position: absolute;
        z-index: 18;
        top: 62px;
        left: 50%;
        transform: translateX(-50%);
        max-width: min(360px, calc(100% - 32px));
        padding: 9px 12px;
        border-radius: 8px;
        color: #fff;
        background: rgba(15, 23, 42, 0.88);
        font-size: 0.86rem;
        font-weight: 900;
        text-align: center;
      }

      .placement-toast[data-tone="up"] {
        background: rgba(20, 83, 45, 0.9);
      }

      .placement-toast[data-tone="down"] {
        background: rgba(127, 29, 29, 0.9);
      }

      .match-overlay {
        position: absolute;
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
        background: var(--accent);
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
        width: min(210px, calc(100% - 28px));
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

      @media (max-width: 720px) {
        .hud-overlay {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .lobby-leaderboard {
          top: auto;
          bottom: 126px;
          left: 14px;
          right: 14px;
        }

        .dev-status,
        .playfield-overlay {
          display: none;
        }

        .connection-overlay {
          max-width: 42%;
        }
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
        <section class="lobby-overlay" id="lobby-overlay" aria-label="Game lobby">
          <h1>Rooftop Rush</h1>
          <div class="lobby-meta" aria-label="Lobby status">
            <span id="lobby-player-count">Players 1</span>
            <span id="lobby-local-status">Idle</span>
          </div>
          <label class="lobby-field" for="lobby-room-code">
            Room
            <input id="lobby-room-code" readonly value="" />
          </label>
          <label class="lobby-field" for="player-name-input">
            Player
            <input id="player-name-input" maxlength="18" value="you" />
          </label>
          <div class="action-row">
            <button type="button" class="action-btn" id="copy-room-link-button">Copy Link</button>
            <button type="button" class="action-btn primary" id="start-run-button">Start Run</button>
          </div>
        </section>
        <div class="placement-toast" id="placement-toast" aria-live="polite" hidden></div>
        <div class="connection-overlay" id="connection-overlay">Connecting...</div>
        <div class="playfield-overlay" id="playfield-overlay">Waiting for run start...</div>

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

        <section class="dev-status" id="dev-status" aria-label="Development status">
          <span id="status-line">Booting browser shell...</span>
          <span id="phase-line">Phase: waiting</span>
          <span id="loop-chip">Loop: idle</span>
          <span id="error-box">No transport errors.</span>
        </section>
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
    roomId: resolveRoomId(),
    humanPlayerId: resolvePlayerId(),
    displayName: loadDisplayName(),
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
    runActive: false,
    joined: false,
    loopHandle: null,
    errorMessage: null,
    lastRank: null,
    lastZoneId: null,
    zoneToastHandle: null,
    placeToastHandle: null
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
  const lobbyOverlay = document.getElementById("lobby-overlay");
  const lobbyRoomCode = document.getElementById("lobby-room-code");
  const playerNameInput = document.getElementById("player-name-input");
  const copyRoomLinkButton = document.getElementById("copy-room-link-button");
  const startRunButton = document.getElementById("start-run-button");
  const lobbyPlayerCount = document.getElementById("lobby-player-count");
  const lobbyLocalStatus = document.getElementById("lobby-local-status");
  const placementToast = document.getElementById("placement-toast");

  function createPhaserRunSceneClass(PhaserGlobal) {
    return class PhaserRunScene extends PhaserGlobal.Scene {
      constructor() {
        super("precision-run");
        this.display = {
          clouds: [],
          cityFar: [],
          cityNear: [],
          platforms: [],
          platformCaps: [],
          challengePlatforms: [],
          platformsGroup: null,
          hazards: [],
          hazardsGroup: null,
          player: null,
          playerAccent: null,
          water: null,
          waterWave: null
        };
        this.localRun = createLocalRunState();
      }

      preload() {
        preloadKenneyAssetPack(this);
      }

      create() {
        const runConfig = config.runPhysics || {};
        this.cameras.main.setBackgroundColor("#5ebcff");
        this.physics.world.setBounds(0, -20000, runConfig.worldWidthPx || 720, 20720);
        if (this.physics.world.setFPS) {
          this.physics.world.setFPS(runConfig.arcadeFps || 60);
        }
        this.physics.world.gravity.y = runConfig.gravityY || 1750;

        renderCityParallax(this, { tick: 0 });
        this.display.platformsGroup = this.physics.add.staticGroup();
        this.display.hazardsGroup = this.physics.add.staticGroup();
        buildInitialRunPlatforms(this);
        this.display.water = hasKenneyTexture(this, "kenney-water")
          ? this.add.tileSprite(360, 690, 760, 130, "kenney-water").setDepth(20).setAlpha(0.9)
          : this.add.rectangle(360, 690, 760, 100, 0x0369a1, 0.9).setDepth(20);
        this.display.waterWave = hasKenneyTexture(this, "kenney-water-top")
          ? this.add.tileSprite(360, 640, 760, 32, "kenney-water-top").setDepth(21)
          : this.add.graphics().setDepth(21);

        const spawn = config.playerSpawn || {};
        const spawnX = Number(spawn.centerX) || 360;
        const spawnY = Number(spawn.centerY) || 628;
        const player = hasKenneyTexture(this, "kenney-player-idle")
          ? this.add.image(spawnX, spawnY, "kenney-player-idle").setDepth(31)
          : this.add.rectangle(
            spawnX,
            spawnY,
            runConfig.playerWidthPx || 34,
            runConfig.playerHeightPx || 46,
            0xf97316
          ).setDepth(31);
        if (typeof player.setDisplaySize === "function") {
          player.setDisplaySize(
            Math.max(40, (runConfig.playerWidthPx || 34) * 1.55),
            Math.max(52, (runConfig.playerHeightPx || 46) * 1.45)
          );
        }
        this.display.playerAccent = this.add.text(
          spawnX,
          spawnY - 40,
          "YOU",
          {
            fontFamily: "Inter, Arial, sans-serif",
            fontSize: "11px",
            fontStyle: "900",
            color: "#102334",
            backgroundColor: "#facc15",
            padding: { left: 5, right: 5, top: 2, bottom: 2 }
          }
        ).setOrigin(0.5).setDepth(32);
        this.physics.add.existing(player);
        if (player.body && typeof player.body.setSize === "function") {
          player.body.setSize(runConfig.playerWidthPx || 34, runConfig.playerHeightPx || 46, true);
        }
        player.body.setCollideWorldBounds(true);
        player.body.setMaxVelocity(runConfig.maxVelocityX || 330, runConfig.maxFallVelocityY || 980);
        player.body.setDragX(runConfig.horizontalDragX || 2200);
        this.display.player = player;
        this.physics.add.collider(player, this.display.platformsGroup, (_playerObject, platformObject) => {
          this.localRun.lastGroundedAtMs = performance.now();
          handleCrackedPlatformContact(this, platformObject);
        });
        this.physics.add.overlap(player, this.display.hazardsGroup, () => {
          endLocalRun(this, "spikes");
        });

        resetLocalSceneForRun(this);
        state.phaserScene = this;
        state.rendererReady = true;
        state.rendererMode = "phaser";
        setScenePhysicsPaused(this, !state.runActive);
      }

      update(time) {
        if (!state.runActive) {
          return;
        }
        applyChallengePlatformMotion(this, time);
        updateCrackedPlatforms(this, time);
        applyRunControls(this, time);
        updateRunCameraAndScore(this, time);
      }

      renderSnapshot(flow) {
        renderSnapshotToScene(this, flow);
      }
    };
  }

  function preloadKenneyAssetPack(scene) {
    const images = config.assetPack && config.assetPack.images ? config.assetPack.images : {};
    Object.keys(images).forEach((name) => {
      const key = "kenney-" + name.replace(/[A-Z]/g, (match) => "-" + match.toLowerCase());
      scene.load.image(key, images[name]);
    });
  }

  function hasKenneyTexture(scene, key) {
    return Boolean(scene && scene.textures && typeof scene.textures.exists === "function" && scene.textures.exists(key));
  }

  function resolveKenneyPlayerTexture(scene) {
    const player = scene.display.player;
    const body = player && player.body;
    if (scene.localRun.dead && hasKenneyTexture(scene, "kenney-player-hit")) {
      return "kenney-player-hit";
    }
    if (body && Number(body.velocity && body.velocity.y) < -40 && hasKenneyTexture(scene, "kenney-player-jump")) {
      return "kenney-player-jump";
    }
    if (body && Math.abs(Number(body.velocity && body.velocity.x) || 0) > 35) {
      return Math.floor(performance.now() / 130) % 2 === 0 && hasKenneyTexture(scene, "kenney-player-walk-a")
        ? "kenney-player-walk-a"
        : "kenney-player-walk-b";
    }
    return "kenney-player-idle";
  }

  function updateKenneyPlayerSprite(scene) {
    if (!scene.display.player || typeof scene.display.player.setTexture !== "function") {
      return;
    }
    const textureKey = resolveKenneyPlayerTexture(scene);
    if (hasKenneyTexture(scene, textureKey)) {
      scene.display.player.setTexture(resolveKenneyPlayerTexture(scene));
    }
  }

  initialiseLobbyControls();
  bindKeyboardControls();
  replayButton.addEventListener("click", () => {
    void restartLocalRun();
  });

  void bootstrap().catch((error) => {
    state.running = false;
    setError("bootstrap_failed: " + getErrorMessage(error));
    render();
  });

  async function bootstrap() {
    statusLine.textContent = "Creating lobby...";
    createPhaserGame();
    syncLobbyUrl();
    await ensureRoom();
    await postJson(config.transportBaseUrl + "/v1/rooms/" + state.roomId + "/players", {
      playerId: state.humanPlayerId,
      spawnHeight: 0,
      spawnX: 0.5,
      nowMs: Date.now()
    });
    state.joined = true;
    state.sequences[state.humanPlayerId] = 0;
    await reportRunState("idle", 0, { displayName: state.displayName });
    state.flowState = await getFlowState();
    statusLine.textContent = "Lobby live.";
    render();
    startLobbyPolling();
  }

  function initialiseLobbyControls() {
    if (lobbyRoomCode) {
      lobbyRoomCode.value = state.roomId;
    }
    if (playerNameInput) {
      playerNameInput.value = state.displayName;
      playerNameInput.addEventListener("change", () => {
        state.displayName = sanitizeDisplayName(playerNameInput.value);
        playerNameInput.value = state.displayName;
        saveDisplayName(state.displayName);
        if (state.joined && !state.runActive) {
          void reportRunState("idle", getLocalScore()).catch((error) => {
            setError("name_update_failed: " + getErrorMessage(error));
            render();
          });
        }
      });
    }
    if (copyRoomLinkButton) {
      copyRoomLinkButton.addEventListener("click", () => {
        void copyLobbyUrl();
      });
    }
    if (startRunButton) {
      startRunButton.addEventListener("click", () => {
        void startLocalRun();
      });
    }
  }

  async function startLocalRun() {
    if (state.runActive || !state.joined) {
      return;
    }
    state.displayName = sanitizeDisplayName(playerNameInput && playerNameInput.value ? playerNameInput.value : state.displayName);
    saveDisplayName(state.displayName);
    state.runActive = true;
    state.lastRank = null;
    state.lastZoneId = null;
    if (lobbyOverlay) {
      lobbyOverlay.hidden = true;
    }
    if (startRunButton) {
      startRunButton.disabled = true;
    }
    resultsOverlay.hidden = true;
    resetLocalSceneForRun(state.phaserScene);
    setScenePhysicsPaused(state.phaserScene, false);
    statusLine.textContent = "Run live.";
    playfieldOverlay.textContent = "Run started | renderer " + state.rendererMode;

    try {
      await reportRunState("running", 0, {
        runStartedAtMs: Date.now(),
        displayName: state.displayName
      });
    } catch (error) {
      setError("run_start_failed: " + getErrorMessage(error));
      render();
    }
  }

  async function restartLocalRun() {
    if (state.runActive) {
      return;
    }
    if (!state.joined) {
      await bootstrap();
      return;
    }
    await startLocalRun();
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
      backgroundColor: "#5ebcff",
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

  async function ensureRoom() {
    const response = await fetch(config.transportBaseUrl + "/v1/rooms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomId: state.roomId, nowMs: Date.now() })
    });
    const payload = await readJson(response);
    if (response.ok || response.status === 409) {
      return payload;
    }
    throw new Error(payload && payload.error ? payload.error : "room_create_failed:" + response.status);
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
      displayName: state.displayName,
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
    const payload = await readJson(response);
    if (!response.ok) {
      throw new Error(payload && payload.error ? payload.error : "request_failed:" + response.status);
    }
    return payload;
  }

  async function readJson(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  function resolveDirectionalIntent(controlState) {
    const horizontalConflict = controlState.keyboardLeftActive && controlState.keyboardRightActive;
    const horizontal = controlState.keyboardLeftActive === controlState.keyboardRightActive ? 0 : controlState.keyboardLeftActive ? -1 : 1;
    const jumpPressed = controlState.keyboardJumpActive;
    const thrust = controlState.keyboardDropActive ? -0.5 : jumpPressed && (horizontal !== 0 || horizontalConflict) ? 0 : jumpPressed ? 1 : 0;
    return { thrust, horizontal, jumpPressed };
  }

  function createLocalRunState() {
    return {
      startedAtMs: Date.now(),
      lastGroundedAtMs: 0,
      lastJumpPressedAtMs: null,
      bestHeightPx: 0,
      lastReportedScore: -1,
      lastReportedAtMs: 0,
      lastTimeMs: 0,
      waterPressurePx: 0,
      dead: false
    };
  }

  function resetLocalSceneForRun(scene) {
    if (!scene || !scene.display || !scene.display.player) {
      return;
    }
    const runConfig = config.runPhysics || {};
    const spawn = config.playerSpawn || {};
    const player = scene.display.player;
    const spawnX = Number(spawn.centerX) || 360;
    const spawnY = Number(spawn.centerY) || 628;
    player.setPosition(spawnX, spawnY);
    player.rotation = 0;
    if (scene.display.playerAccent) {
      scene.display.playerAccent.setPosition(spawnX, spawnY - 42);
      scene.display.playerAccent.rotation = 0;
    }
    if (player.body) {
      if (typeof player.body.setVelocity === "function") {
        player.body.setVelocity(0, 0);
      } else {
        player.body.velocity.x = 0;
        player.body.velocity.y = 0;
      }
      if (typeof player.body.setAcceleration === "function") {
        player.body.setAcceleration(0, 0);
      }
      player.body.setMaxVelocity(runConfig.maxVelocityX || 330, runConfig.maxFallVelocityY || 980);
    }
    scene.localRun = createLocalRunState();
    scene.localRun.lastGroundedAtMs = performance.now();
    scene.localRun.lastTimeMs = performance.now();
    scene.cameras.main.scrollY = 0;
    resetChallengePlatforms(scene);
  }

  function setScenePhysicsPaused(scene, paused) {
    if (!scene || !scene.physics) {
      return;
    }
    if (paused && typeof scene.physics.pause === "function") {
      scene.physics.pause();
    }
    if (!paused && typeof scene.physics.resume === "function") {
      scene.physics.resume();
    }
    if (scene.physics.world) {
      if (paused && typeof scene.physics.world.pause === "function") {
        scene.physics.world.pause();
      }
      if (!paused && typeof scene.physics.world.resume === "function") {
        scene.physics.world.resume();
      }
    }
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
    platformSpecs.forEach((spec, index) => {
      const shadow = scene.add.rectangle(spec.centerX + 3, spec.centerY + 5, spec.width, spec.height, 0x0f172a, 0.18).setDepth(9);
      const platform = scene.add.rectangle(spec.centerX, spec.centerY, spec.width, spec.height, 0x14532d).setDepth(10);
      const cap = scene.add.rectangle(spec.centerX, spec.centerY - spec.height * 0.28, spec.width, Math.max(6, spec.height * 0.44), 0x86efac).setDepth(11);
      const visuals = createKenneyPlatformVisuals(scene, spec, index);
      const hazard = createKenneySpikeHazard(scene, spec);
      if (visuals.length > 0) {
        platform.alpha = 0.01;
        cap.alpha = 0;
      }
      platform.challengeIndex = index;
      scene.physics.add.existing(platform, true);
      scene.display.platforms.push(platform);
      scene.display.platformCaps.push({ cap, shadow, visuals });
      scene.display.challengePlatforms.push({
        platform,
        cap,
        shadow,
        visuals,
        hazard,
        spec,
        baseX: spec.centerX,
        crackedAtMs: null,
        disabled: false
      });
      scene.display.platformsGroup.add(platform);
    });
    scene.display.platformsGroup.refresh();
    if (scene.display.hazardsGroup) {
      scene.display.hazardsGroup.refresh();
    }
  }

  function createKenneyPlatformVisuals(scene, spec, index) {
    const keys = resolveKenneyPlatformKeys(spec && spec.kind ? spec.kind : "stable");
    if (!hasKenneyTexture(scene, keys.middle)) {
      return [];
    }
    const platformWidth = Math.max(48, Number(spec.width) || 120);
    const visualHeight = Math.max(28, (Number(spec.height) || 18) * 1.8);
    const endWidth = Math.min(32, Math.max(22, platformWidth * 0.22));
    const middleWidth = Math.max(18, platformWidth - endWidth * 2);
    const y = Number(spec.centerY) || 0;
    const depth = 13 + (index % 2) * 0.01;
    const middle = scene.add.tileSprite(Number(spec.centerX) || 0, y, middleWidth, visualHeight, keys.middle).setDepth(depth);
    const left = hasKenneyTexture(scene, keys.left)
      ? scene.add.image((Number(spec.centerX) || 0) - middleWidth / 2 - endWidth / 2, y, keys.left).setDepth(depth + 0.01)
      : null;
    const right = hasKenneyTexture(scene, keys.right)
      ? scene.add.image((Number(spec.centerX) || 0) + middleWidth / 2 + endWidth / 2, y, keys.right).setDepth(depth + 0.01)
      : null;
    if (left && typeof left.setDisplaySize === "function") {
      left.setDisplaySize(endWidth, visualHeight);
    }
    if (right && typeof right.setDisplaySize === "function") {
      right.setDisplaySize(endWidth, visualHeight);
    }
    const visuals = [{ node: middle, offsetX: 0 }];
    if (left) {
      visuals.push({ node: left, offsetX: -middleWidth / 2 - endWidth / 2 });
    }
    if (right) {
      visuals.push({ node: right, offsetX: middleWidth / 2 + endWidth / 2 });
    }
    tintKenneyPlatformVisuals({ visuals, spec }, index, 1);
    return visuals;
  }

  function resolveKenneyPlatformKeys(kind) {
    if (kind === "moving") {
      return {
        left: "kenney-platform-moving-left",
        middle: "kenney-platform-moving-middle",
        right: "kenney-platform-moving-right"
      };
    }
    if (kind === "cracked") {
      return {
        left: "kenney-platform-cracked-left",
        middle: "kenney-platform-cracked-middle",
        right: "kenney-platform-cracked-right"
      };
    }
    return {
      left: "kenney-platform-stable-left",
      middle: "kenney-platform-stable-middle",
      right: "kenney-platform-stable-right"
    };
  }

  function tintKenneyPlatformVisuals(item, index, alpha) {
    if (!item.visuals || item.visuals.length === 0) {
      return;
    }
    const kind = item.spec && item.spec.kind ? item.spec.kind : "stable";
    const tint = kind === "moving" ? 0xb7dcff : kind === "cracked" ? 0xffd166 : index % 2 === 0 ? 0xffffff : 0xdff7c2;
    item.visuals.forEach((visual) => {
      if (typeof visual.node.setTint === "function") {
        visual.node.setTint(tint);
      }
      visual.node.alpha = alpha;
    });
  }

  function setKenneyPlatformVisualVisibility(item, visible) {
    if (!item.visuals) {
      return;
    }
    item.visuals.forEach((visual) => {
      visual.node.visible = visible;
    });
  }

  function createKenneySpikeHazard(scene, spec) {
    if (!spec || !spec.hazard || spec.hazard.kind !== "spikes") {
      return null;
    }
    const hazardSpec = spec.hazard;
    const x = Number(spec.centerX || 0) + Number(hazardSpec.offsetX || 0);
    const y = Number(spec.centerY || 0) - (Number(spec.height || 18) / 2) - (Number(hazardSpec.height || 22) / 2) + 4;
    const width = Number(hazardSpec.width || 34);
    const height = Number(hazardSpec.height || 22);
    const hazard = hasKenneyTexture(scene, "kenney-hazard-spike")
      ? scene.add.image(x, y, "kenney-hazard-spike").setDepth(24)
      : scene.add.rectangle(x, y, width, height, 0xef4444, 0.95).setDepth(24);
    if (typeof hazard.setDisplaySize === "function") {
      hazard.setDisplaySize(width, height);
    }
    hazard.challengeHazard = "spikes";
    hazard.hazardOffsetX = Number(hazardSpec.offsetX || 0);
    scene.physics.add.existing(hazard, true);
    if (hazard.body && typeof hazard.body.setSize === "function") {
      hazard.body.setSize(width * 0.82, height * 0.62, true);
    }
    if (scene.display.hazardsGroup) {
      scene.display.hazardsGroup.add(hazard);
    }
    scene.display.hazards.push(hazard);
    return hazard;
  }

  function moveKenneySpikeHazard(item, x) {
    if (!item.hazard) {
      return;
    }
    item.hazard.x = x + Number(item.hazard.hazardOffsetX || 0);
    if (item.hazard.body && typeof item.hazard.body.updateFromGameObject === "function") {
      item.hazard.body.updateFromGameObject();
    } else if (typeof item.hazard.refreshBody === "function") {
      item.hazard.refreshBody();
    }
  }

  function resetChallengePlatforms(scene) {
    if (!scene || !scene.display || !Array.isArray(scene.display.challengePlatforms)) {
      return;
    }
    scene.display.challengePlatforms.forEach((item) => {
      item.crackedAtMs = null;
      item.disabled = false;
      moveChallengePlatform(item, item.baseX);
      item.platform.visible = true;
      item.cap.visible = true;
      item.shadow.visible = true;
      item.platform.alpha = item.visuals && item.visuals.length > 0 ? 0.01 : 1;
      item.cap.alpha = item.visuals && item.visuals.length > 0 ? 0 : 1;
      if (item.hazard) {
        item.hazard.visible = true;
        item.hazard.alpha = 1;
        if (item.hazard.body) {
          item.hazard.body.enable = true;
        }
      }
      setKenneyPlatformVisualVisibility(item, true);
      tintKenneyPlatformVisuals(item, 0, 1);
      if (item.platform.body) {
        item.platform.body.enable = true;
      }
    });
  }

  function applyChallengePlatformMotion(scene, time) {
    if (!scene || !scene.display || !Array.isArray(scene.display.challengePlatforms)) {
      return;
    }
    scene.display.challengePlatforms.forEach((item) => {
      if (item.disabled || !item.spec || !item.spec.movement) {
        return;
      }
      const movement = item.spec.movement;
      const phase = Number(movement.phase || 0);
      const periodMs = Math.max(1, Number(movement.periodMs) || 1);
      const amplitudePx = Number(movement.amplitudePx) || 0;
      const nextX = item.baseX + Math.sin((time / periodMs) * Math.PI * 2 + phase) * amplitudePx;
      moveChallengePlatform(item, nextX);
    });
  }

  function handleCrackedPlatformContact(scene, platformObject) {
    if (!scene || !platformObject || !scene.display || !Array.isArray(scene.display.challengePlatforms)) {
      return;
    }
    const platform = platformObject.gameObject || platformObject;
    const item = scene.display.challengePlatforms.find((candidate) => candidate.platform === platform);
    if (!item || item.disabled || !item.spec || item.spec.kind !== "cracked" || item.crackedAtMs !== null) {
      return;
    }
    item.crackedAtMs = scene.time && Number.isFinite(scene.time.now) ? scene.time.now : performance.now();
    item.cap.setFillStyle(0xfacc15, 1);
    item.platform.setFillStyle(0x92400e, 1);
    tintKenneyPlatformVisuals(item, 0, 0.72);
  }

  function updateCrackedPlatforms(scene, time) {
    if (!scene || !scene.display || !Array.isArray(scene.display.challengePlatforms)) {
      return;
    }
    scene.display.challengePlatforms.forEach((item) => {
      if (item.disabled || item.crackedAtMs === null) {
        return;
      }
      const elapsedMs = time - item.crackedAtMs;
      item.platform.alpha = elapsedMs % 140 < 70 ? 0.58 : 1;
      item.cap.alpha = item.platform.alpha;
      if (item.visuals && item.visuals.length > 0) {
        item.platform.alpha = 0.01;
        item.cap.alpha = 0;
        tintKenneyPlatformVisuals(item, 0, elapsedMs % 140 < 70 ? 0.5 : 1);
      }
      if (elapsedMs < 520) {
        return;
      }
      item.disabled = true;
      item.platform.visible = false;
      item.cap.visible = false;
      item.shadow.visible = false;
      setKenneyPlatformVisualVisibility(item, false);
      if (item.hazard) {
        item.hazard.visible = false;
        if (item.hazard.body) {
          item.hazard.body.enable = false;
        }
      }
      if (item.platform.body) {
        item.platform.body.enable = false;
      }
    });
  }

  function moveChallengePlatform(item, x) {
    item.platform.x = x;
    item.cap.x = x;
    item.shadow.x = x + 3;
    if (item.visuals) {
      item.visuals.forEach((visual) => {
        visual.node.x = x + visual.offsetX;
      });
    }
    moveKenneySpikeHazard(item, x);
    if (item.platform.body && typeof item.platform.body.updateFromGameObject === "function") {
      item.platform.body.updateFromGameObject();
    } else if (typeof item.platform.refreshBody === "function") {
      item.platform.refreshBody();
    }
  }

  function applyRunControls(scene, time) {
    const player = scene.display.player;
    const body = player && player.body;
    if (!body || scene.localRun.dead || !state.runActive) {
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
    if (!player || !player.body || !state.runActive) {
      return;
    }
    const startY = 660;
    const heightPx = Math.max(0, Math.round(startY - player.y));
    const deltaMs = scene.localRun.lastTimeMs > 0 ? Math.max(0, time - scene.localRun.lastTimeMs) : 0;
    scene.localRun.lastTimeMs = time;
    scene.localRun.bestHeightPx = Math.max(scene.localRun.bestHeightPx, heightPx);
    scene.localRun.waterPressurePx = Math.min(
      210,
      scene.localRun.waterPressurePx + (deltaMs / 1000) * 3.2 * resolveWaterPressureMultiplier(scene.localRun.bestHeightPx),
    );
    const zone = resolveChallengeZone(scene.localRun.bestHeightPx);
    if (zone && zone.id !== state.lastZoneId) {
      announceZoneChange(zone);
      state.lastZoneId = zone.id;
    }
    scene.cameras.main.scrollY = Math.min(scene.cameras.main.scrollY, player.y - 430);
    const cadence = Number(config.runPhysics && config.runPhysics.scoreReportCadenceMs) || 250;
    if (time - scene.localRun.lastReportedAtMs >= cadence && scene.localRun.bestHeightPx !== scene.localRun.lastReportedScore) {
      scene.localRun.lastReportedAtMs = time;
      scene.localRun.lastReportedScore = scene.localRun.bestHeightPx;
      void reportRunState("running", scene.localRun.bestHeightPx);
    }
    const waterLineY = scene.cameras.main.scrollY + 700 - scene.localRun.waterPressurePx;
    if (!scene.localRun.dead && player.y > waterLineY + 92) {
      endLocalRun(scene, "water");
    }
  }

  function endLocalRun(scene, reason) {
    if (!scene || !scene.localRun || scene.localRun.dead) {
      return;
    }
    scene.localRun.dead = true;
    state.runActive = false;
    setScenePhysicsPaused(scene, true);
    void reportRunState("dead", scene.localRun.bestHeightPx, { runEndedAtMs: Date.now() });
    resultsOverlay.hidden = false;
    const reasonLabel = reason === "spikes" ? "Spike trap" : "Flood caught you";
    finalPlacement.textContent = reasonLabel + " | Score: " + scene.localRun.bestHeightPx;
    playfieldOverlay.textContent = "Run ended | renderer " + state.rendererMode;
  }

  function render() {
    const flow = state.flowState;
    if (flow) {
      drawSpriteFrame(flow);
      renderCompactHud(flow);
      renderLobbyPanel(flow);
      phaseLine.textContent = "Phase: " + flow.phase;
      loopChip.textContent = "Loop: " + (state.running ? "active" : "stopped");
      if (!state.runActive && resultsOverlay.hidden) {
        playfieldOverlay.textContent = "Lobby ready | renderer " + state.rendererMode;
      } else if (state.runActive) {
        playfieldOverlay.textContent = "Score loop | renderer " + state.rendererMode;
      }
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
    sky.addColorStop(0, "#315b9b");
    sky.addColorStop(0.45, "#57b7ff");
    sky.addColorStop(1, "#ffd09a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 720, 720);
    ctx.fillStyle = "rgba(15, 23, 42, 0.24)";
    for (let index = 0; index < 8; index += 1) {
      const width = 42 + (index % 3) * 18;
      const height = 120 + (index % 4) * 36;
      ctx.fillRect(index * 92 - 18, 720 - height, width, height);
    }
    ctx.fillStyle = "#14532d";
    ctx.fillRect(285, 660, 150, 18);
    ctx.fillStyle = "#86efac";
    ctx.fillRect(285, 650, 150, 8);
    const entry = getLocalLeaderboardEntry(flow);
    ctx.fillStyle = "#f97316";
    ctx.fillRect(343, 606, 34, 46);
    ctx.fillStyle = "#ffedd5";
    ctx.fillRect(352, 614, 16, 8);
    ctx.fillStyle = "#102334";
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
    if (scene.display.cityFar.length === 0) {
      for (let index = 0; index < 10; index += 1) {
        const width = 46 + (index % 4) * 12;
        const height = 120 + (index % 5) * 28;
        const far = scene.add.rectangle(index * 78 - 20, 720, width, height, 0x315b9b, 0.22).setOrigin(0.5, 1).setDepth(0);
        const near = scene.add.rectangle(index * 86 - 30, 720, width + 14, height * 0.72, 0x0f172a, 0.16).setOrigin(0.5, 1).setDepth(0);
        if (typeof far.setScrollFactor === "function") {
          far.setScrollFactor(0.16);
          near.setScrollFactor(0.28);
        }
        scene.display.cityFar.push(far);
        scene.display.cityNear.push(near);
      }
    }
    if (scene.display.clouds.length === 0) {
      if (hasKenneyTexture(scene, "kenney-background-clouds")) {
        const clouds = scene.add.tileSprite(360, 118, 760, 176, "kenney-background-clouds").setDepth(1).setAlpha(0.92);
        if (typeof clouds.setScrollFactor === "function") {
          clouds.setScrollFactor(0.22);
        }
        scene.display.clouds.push(clouds);
      } else {
        for (let index = 0; index < 7; index += 1) {
          const cloud = scene.add.ellipse(90 + index * 120, 80 + (index % 3) * 52, 104, 34, 0xffffff, 0.55).setDepth(1);
          if (typeof cloud.setScrollFactor === "function") {
            cloud.setScrollFactor(0.22);
          }
          scene.display.clouds.push(cloud);
        }
      }
    }
    const tick = Number(world.tick || 0);
    scene.display.clouds.forEach((cloud, index) => {
      if (typeof cloud.setTilePosition === "function") {
        cloud.setTilePosition(-tick * 0.12, 0);
      } else {
        cloud.x = ((90 + index * 130 + tick * (0.16 + index * 0.02)) % 840) - 60;
      }
    });
    scene.display.cityFar.forEach((layer, index) => {
      if (typeof layer.setTilePosition === "function") {
        layer.setTilePosition(-tick * (0.04 + index * 0.02), 0);
      }
    });
  }

  function renderRooftopPlatforms(scene) {
    scene.display.challengePlatforms.forEach((item, index) => {
      if (item.disabled) {
        return;
      }
      const kind = item.spec && item.spec.kind ? item.spec.kind : "stable";
      const base = kind === "moving" ? 0x1d4ed8 : kind === "cracked" ? 0x92400e : index % 3 === 0 ? 0x166534 : 0x14532d;
      const cap = kind === "moving" ? 0x93c5fd : kind === "cracked" ? 0xfacc15 : index % 2 === 0 ? 0x86efac : 0x4ade80;
      item.platform.setFillStyle(base, 1);
      item.cap.setFillStyle(cap, 1);
      item.shadow.setFillStyle(0x0f172a, 0.18);
      if (item.visuals && item.visuals.length > 0) {
        item.platform.alpha = 0.01;
        item.cap.alpha = 0;
        tintKenneyPlatformVisuals(item, index, item.crackedAtMs === null ? 1 : item.platform.alpha);
      }
    });
  }

  function renderFloodwaterHazard(scene) {
    if (!scene.display.water || !scene.display.player) {
      return;
    }
    const waterY = scene.cameras.main.scrollY + 700 - (scene.localRun.waterPressurePx || 0);
    scene.display.water.setPosition(360, waterY + 50);
    if (typeof scene.display.water.setSize === "function") {
      scene.display.water.setSize(760, 120);
    }
    if (typeof scene.display.water.setTilePosition === "function") {
      scene.display.water.setTilePosition(performance.now() * 0.025, 0);
    }
    if (typeof scene.display.waterWave.setTilePosition === "function") {
      scene.display.waterWave.setPosition(360, waterY + Math.sin(performance.now() * 0.008) * 3);
      scene.display.waterWave.setTilePosition(performance.now() * 0.04, 0);
      return;
    }
    if (typeof scene.display.waterWave.clear === "function") {
      scene.display.waterWave.clear();
      scene.display.waterWave.fillStyle(0x7dd3fc, 0.82);
      for (let x = -40; x < 780; x += 40) {
        scene.display.waterWave.fillCircle(x, waterY + Math.sin((performance.now() + x) * 0.008) * 4, 18);
      }
      scene.display.waterWave.fillStyle(0xfacc15, 0.2);
      scene.display.waterWave.fillRect(0, waterY + 22, 720, 4);
    }
  }

  function renderLocalRunner(scene) {
    if (!scene.display.player) {
      return;
    }
    updateKenneyPlayerSprite(scene);
    scene.display.player.rotation = Number(scene.display.player.body.velocity.x || 0) / 2400;
    if (scene.display.playerAccent) {
      scene.display.playerAccent.setPosition(scene.display.player.x, scene.display.player.y - 42);
      scene.display.playerAccent.rotation = scene.display.player.rotation * 0.3;
    }
  }

  function renderLobbyLeaderboard(flow) {
    const panel = document.getElementById("lobby-leaderboard");
    if (!panel) {
      return;
    }
    const entries = getLeaderboardEntries(flow);
    panel.innerHTML = entries.slice(0, 6).map((entry) => (
      '<div class="leaderboard-row">' +
        '<strong>#' + escapeHtml(String(entry.rank || 1)) + '</strong>' +
        '<span>' + escapeHtml(String(entry.displayName || entry.playerId)) +
          '<br><small>' + escapeHtml(String(entry.status || "idle")) + ' | best ' + escapeHtml(String(entry.bestScore || 0)) + '</small></span>' +
        '<b>' + escapeHtml(String(entry.currentScore || 0)) + '</b>' +
      '</div>'
    )).join("");
  }

  function renderLobbyPanel(flow) {
    const entries = getLeaderboardEntries(flow);
    const local = getLocalLeaderboardEntry(flow);
    if (lobbyPlayerCount) {
      lobbyPlayerCount.textContent = "Players " + Math.max(entries.length, 1);
    }
    if (lobbyLocalStatus) {
      lobbyLocalStatus.textContent = local ? String(local.status || "idle") : "Idle";
    }
    if (startRunButton) {
      startRunButton.disabled = !state.joined || state.runActive;
    }
    if (lobbyOverlay && !state.runActive && resultsOverlay.hidden) {
      lobbyOverlay.hidden = false;
    }
  }

  function renderCompactHud(flow) {
    const entry = getLocalLeaderboardEntry(flow);
    document.getElementById("hud-height").textContent = "Height " + (entry ? entry.currentScore : 0);
    document.getElementById("hud-current-score").textContent = "Score " + (entry ? entry.currentScore : 0);
    document.getElementById("hud-best-score").textContent = "Best " + (entry ? entry.bestScore : 0);
    document.getElementById("hud-rank").textContent = "Rank " + (entry ? "#" + entry.rank : "--");
    document.getElementById("hud-players-left").textContent = "Players " + Math.max(getLeaderboardEntries(flow).length, 1);
    if (entry && state.runActive) {
      announcePlaceChange(state.lastRank, entry.rank);
      state.lastRank = entry.rank;
    } else if (entry) {
      state.lastRank = entry.rank;
    }
    renderLobbyLeaderboard(flow);
    connectionOverlay.textContent = state.errorMessage ? "Connection issue" : "Room " + state.roomId;
  }

  function announcePlaceChange(previousRank, nextRank) {
    if (!placementToast || previousRank === null || !nextRank || previousRank === nextRank) {
      return;
    }
    const movedUp = nextRank < previousRank;
    placementToast.dataset.tone = movedUp ? "up" : "down";
    placementToast.textContent = movedUp ? "You climbed to #" + nextRank : "You dropped to #" + nextRank;
    placementToast.hidden = false;
    if (state.placeToastHandle) {
      window.clearTimeout(state.placeToastHandle);
    }
    state.placeToastHandle = window.setTimeout(() => {
      placementToast.hidden = true;
    }, 1800);
  }

  function announceZoneChange(zone) {
    if (!placementToast || !zone || zone.id === "rooftops") {
      return;
    }
    placementToast.dataset.tone = "up";
    placementToast.textContent = "You reached " + zone.label;
    placementToast.hidden = false;
    if (state.zoneToastHandle) {
      window.clearTimeout(state.zoneToastHandle);
    }
    state.zoneToastHandle = window.setTimeout(() => {
      placementToast.hidden = true;
    }, 1800);
  }

  function resolveWaterPressureMultiplier(heightPx) {
    const zone = resolveChallengeZone(heightPx);
    return zone ? Number(zone.waterPressureMultiplier || 1) : 1;
  }

  function resolveChallengeZone(heightPx) {
    const zones = Array.isArray(config.challengeZones) ? config.challengeZones : [];
    const normalizedHeight = Math.max(0, Number(heightPx) || 0);
    let active = zones[0] || null;
    zones.forEach((zone) => {
      if (normalizedHeight >= Number(zone.startsAtHeightPx || 0)) {
        active = zone;
      }
    });
    return active;
  }

  function getLocalScore() {
    const entry = getLocalLeaderboardEntry(state.flowState);
    return entry ? entry.currentScore : 0;
  }

  function getLocalLeaderboardEntry(flow) {
    const entries = getLeaderboardEntries(flow);
    return entries.find((entry) => entry.playerId === state.humanPlayerId) || null;
  }

  function getLeaderboardEntries(flow) {
    return flow && flow.lobbyLeaderboard && Array.isArray(flow.lobbyLeaderboard.entries)
      ? flow.lobbyLeaderboard.entries
      : [];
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

  function resolveRoomId() {
    const params = new URLSearchParams(window.location.search);
    return sanitizeRoomId(params.get("room") || config.roomId || "browser-room");
  }

  function resolvePlayerId() {
    const base = sanitizeRoomId(config.humanPlayerId || "you");
    const randomPart = Math.random().toString(36).slice(2, 8);
    return base + "-" + Date.now().toString(36) + "-" + randomPart;
  }

  function sanitizeRoomId(value) {
    return String(value || "room").trim().replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 48) || "room";
  }

  function sanitizeDisplayName(value) {
    return String(value || "you").trim().replace(/\s+/g, " ").slice(0, 18) || "you";
  }

  function loadDisplayName() {
    try {
      return sanitizeDisplayName(window.localStorage.getItem("rooftop-rush-display-name") || config.humanPlayerId || "you");
    } catch {
      return sanitizeDisplayName(config.humanPlayerId || "you");
    }
  }

  function saveDisplayName(value) {
    try {
      window.localStorage.setItem("rooftop-rush-display-name", sanitizeDisplayName(value));
    } catch {
      // Local storage can be unavailable in locked-down browser contexts.
    }
  }

  function syncLobbyUrl() {
    if (lobbyRoomCode) {
      lobbyRoomCode.value = state.roomId;
    }
    const nextUrl = buildLobbyUrl();
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", nextUrl);
    }
  }

  function buildLobbyUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set("room", state.roomId);
    return url.toString();
  }

  async function copyLobbyUrl() {
    const url = buildLobbyUrl();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      }
      if (copyRoomLinkButton) {
        copyRoomLinkButton.textContent = "Copied";
        window.setTimeout(() => {
          copyRoomLinkButton.textContent = "Copy Link";
        }, 1200);
      }
    } catch (error) {
      setError("copy_failed: " + getErrorMessage(error));
      render();
    }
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
