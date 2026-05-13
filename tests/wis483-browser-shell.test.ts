import { describe, expect, it } from "vitest";

import {
  resolveDirectionalControlIntent,
  renderBrowserPlayableHtml,
  type BrowserControlState,
} from "../src/playable/browser-shell";

function controlState(overrides: Partial<BrowserControlState> = {}): BrowserControlState {
  return {
    keyboardLeftActive: false,
    keyboardRightActive: false,
    keyboardJumpActive: false,
    keyboardDropActive: false,
    ...overrides,
  };
}

describe("WIS-483 Phaser browser playable shell", () => {
  it("resolves laptop directional intent with jumpPressed", () => {
    expect(resolveDirectionalControlIntent(controlState())).toEqual({
      thrust: 0,
      horizontal: 0,
      jumpPressed: false,
    });
    expect(resolveDirectionalControlIntent(controlState({ keyboardLeftActive: true }))).toEqual({
      thrust: 0,
      horizontal: -1,
      jumpPressed: false,
    });
    expect(resolveDirectionalControlIntent(controlState({ keyboardRightActive: true }))).toEqual({
      thrust: 0,
      horizontal: 1,
      jumpPressed: false,
    });
    expect(
      resolveDirectionalControlIntent(
        controlState({
          keyboardLeftActive: true,
          keyboardRightActive: true,
          keyboardJumpActive: true,
        }),
      ),
    ).toEqual({
      thrust: 0,
      horizontal: 0,
      jumpPressed: true,
    });
    expect(resolveDirectionalControlIntent(controlState({ keyboardDropActive: true }))).toEqual({
      thrust: -0.5,
      horizontal: 0,
      jumpPressed: false,
    });
  });

  it("renders Phaser runtime/config hooks and laptop-only shell controls", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "cartoon-sky-room",
      transportBaseUrl: "http://127.0.0.1:7777",
      tickMs: 120,
      maxTicks: 220,
    });

    expect(html).toContain('class="game-shell cartoon-sky"');
    expect(html).toContain('id="game-root"');
    expect(html).toContain('id="playfield-canvas"');
    expect(html).toContain('id="hud-overlay"');
    expect(html).toContain('id="hud-current-score"');
    expect(html).toContain('id="hud-best-score"');
    expect(html).toContain('id="connection-overlay"');
    expect(html).toContain('id="lobby-leaderboard"');
    expect(html).toContain('id="control-state-strip"');
    expect(html).toContain('id="key-left"');
    expect(html).toContain('id="key-jump"');
    expect(html).toContain('id="key-right"');
    expect(html).toContain('id="elim-overlay"');
    expect(html).toContain('id="results-overlay"');
    expect(html).toContain('id="phaser-runtime" src="/vendor/phaser.min.js"');
    expect(html).toContain("window.__BROWSER_PLAYABLE_CONFIG__");
    expect(html).toContain('"renderer":{"engine":"phaser","vendorPath":"/vendor/phaser.min.js"}');
    expect(html).toContain('"roomId":"cartoon-sky-room"');
    expect(html).toContain('"transportBaseUrl":"http://127.0.0.1:7777"');
    expect(html).toContain('"tickMs":120');
    expect(html).toContain('"maxTicks":220');
    expect(html).toContain('"playfield":{"width":720,"height":720}');
    expect(html).toContain('"humanPlayerId":"you"');
    expect(html).toContain('"runPhysics"');
    expect(html).toContain('"initialPlatforms"');
    expect(html).toContain('"scoreReportCadenceMs":250');
    expect(html).not.toContain('"botPlayerId"');
    expect(html).toContain("renderLobbyLeaderboard");

    expect(html).not.toContain("touch-controls");
    expect(html).not.toContain("touchMode");
    expect(html).not.toContain("surface-toggle");
    expect(html).not.toContain("surface mode");
    expect(html).not.toContain("<table");
  });

  it("renders a viewport-safe square playfield shell", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "viewport-room",
      transportBaseUrl: "http://127.0.0.1:7777",
      tickMs: 120,
      maxTicks: 220,
    });

    expect(html).toContain("height: 100dvh;");
    expect(html).toContain("width: min(calc(100vw - 24px), calc(100dvh - 24px), 920px);");
    expect(html).toContain("aspect-ratio: 1 / 1;");
    expect(html).toContain("max-height: calc(100dvh - 24px);");
    expect(html).toContain("id=\"control-state-strip\"");
    expect(html).toContain("id=\"dev-status\"");
  });

  it("renders lobby and placement change affordances", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "lobby-room",
      transportBaseUrl: "http://127.0.0.1:7777",
      tickMs: 120,
      maxTicks: 220,
    });

    expect(html).toContain('id="lobby-overlay"');
    expect(html).toContain('id="lobby-room-code"');
    expect(html).toContain('id="player-name-input"');
    expect(html).toContain('id="copy-room-link-button"');
    expect(html).toContain('id="start-run-button"');
    expect(html).toContain('id="placement-toast"');
    expect(html).toContain("resolveRoomId");
    expect(html).toContain("startLocalRun");
    expect(html).toContain("announcePlaceChange");
    expect(html).toContain("runActive: false");
    expect(html).not.toContain('roomId: config.roomId + "-" + Date.now().toString(36)');
  });

  it("embeds authoritative transport route strings and renderer helper names", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "route-room",
      transportBaseUrl: "http://127.0.0.1:8888",
      tickMs: 100,
      maxTicks: 300,
    });

    for (const route of ["/v1/rooms", "/players", "/run-state", "/flow-state"]) {
      expect(html).toContain(route);
    }
    expect(html).not.toContain("/advance");
    expect(html).not.toContain("/complete");

    for (const helper of [
      "createPhaserRunSceneClass",
      "createPhaserGame",
      "reportRunState",
      "startLobbyPolling",
      "renderSnapshotToScene",
      "drawCanvasFallbackFrame",
      "renderCityParallax",
      "renderRooftopPlatforms",
      "renderFloodwaterHazard",
      "renderLocalRunner",
      "renderLobbyLeaderboard",
      "renderCompactHud",
      "applyChallengePlatformMotion",
      "handleCrackedPlatformContact",
      "resolveWaterPressureMultiplier",
      "announceZoneChange",
    ]) {
      expect(html).toContain(helper);
    }

    expect(html).toContain("const PhaserGlobal = window.Phaser");
    expect(html).toContain("!PhaserGlobal || !PhaserGlobal.Scene");
    expect(html).toContain('state.rendererMode = "canvas-fallback"');
    expect(html).toContain("scene.physics.add.existing(platform, true)");
  });

  it("embeds challenge platform metadata and runtime mechanics", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "challenge-room",
      transportBaseUrl: "http://127.0.0.1:8888",
      tickMs: 100,
      maxTicks: 300,
    });

    expect(html).toContain('"zoneId":"billboards"');
    expect(html).toContain('"zoneId":"cranes"');
    expect(html).toContain('"kind":"moving"');
    expect(html).toContain('"kind":"cracked"');
    expect(html).toContain('"movement":{"axis":"x"');
    expect(html).toContain("challengePlatforms");
    expect(html).toContain("crackedAtMs");
    expect(html).toContain("waterPressurePx");
    expect(html).toContain("You reached ");
  });

  it("loads and renders the Kenney sprite asset pack", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "sprite-room",
      transportBaseUrl: "http://127.0.0.1:8888",
      tickMs: 100,
      maxTicks: 300,
    });

    expect(html).toContain('"assetPack"');
    expect(html).toContain('"name":"Kenney New Platformer Pack"');
    expect(html).toContain('"license":"CC0"');
    expect(html).toContain('"sourceUrl":"https://opengameart.org/content/new-platformer-pack"');
    expect(html).toContain('"/assets/kenney/new-platformer-pack/player/character_green_idle.png"');
    expect(html).toContain('"/assets/kenney/new-platformer-pack/terrain/terrain_grass_horizontal_middle.png"');
    expect(html).toContain('"/assets/kenney/new-platformer-pack/terrain/terrain_stone_horizontal_middle.png"');
    expect(html).toContain('"/assets/kenney/new-platformer-pack/terrain/terrain_dirt_horizontal_middle.png"');
    expect(html).toContain('"/assets/kenney/new-platformer-pack/hazard/spikes.png"');
    expect(html).toContain('"/assets/kenney/new-platformer-pack/hazard/water_top.png"');
    expect(html).toContain("preloadKenneyAssetPack");
    expect(html).toContain("createKenneyPlatformVisuals");
    expect(html).toContain("updateKenneyPlayerSprite");
    expect(html).toContain("setTexture(resolveKenneyPlayerTexture");
    expect(html).toContain("scene.add.tileSprite");
  });

  it("renders escalating spike hazards and ends runs when the player overlaps one", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "spike-room",
      transportBaseUrl: "http://127.0.0.1:8888",
      tickMs: 100,
      maxTicks: 300,
    });

    expect(html).toContain('"hazard":{"kind":"spikes"');
    expect(html).toContain("hazardsGroup");
    expect(html).toContain("createKenneySpikeHazard");
    expect(html).toContain("moveKenneySpikeHazard");
    expect(html).toContain("this.physics.add.overlap(player, this.display.hazardsGroup");
    expect(html).toContain('endLocalRun(this, "spikes")');
    expect(html).toContain("Spike trap");
  });

  it("replays in-place so the same player keeps accumulating best score", () => {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId: "replay-room",
      transportBaseUrl: "http://127.0.0.1:8888",
      tickMs: 100,
      maxTicks: 300,
    });

    expect(html).toContain('id="replay-button"');
    expect(html).toContain("restartLocalRun");
    expect(html).toContain('replayButton.addEventListener("click", () => {');
    expect(html).toContain("void restartLocalRun();");
    expect(html).toContain('await reportRunState("running", 0');
    expect(html).not.toContain("window.location.reload()");
  });
});
