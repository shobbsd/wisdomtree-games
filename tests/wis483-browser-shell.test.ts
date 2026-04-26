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
    ]) {
      expect(html).toContain(helper);
    }

    expect(html).toContain("const PhaserGlobal = window.Phaser");
    expect(html).toContain("!PhaserGlobal || !PhaserGlobal.Scene");
    expect(html).toContain('state.rendererMode = "canvas-fallback"');
    expect(html).toContain("scene.physics.add.existing(platform, true)");
  });
});
