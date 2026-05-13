import { describe, expect, it } from "vitest";

import { resolveBrowserPlayableRuntimeOptions } from "../src/playable/browser-playable";

describe("browser playable runtime options", () => {
  it("uses an explicit external transport base url when configured", () => {
    const options = resolveBrowserPlayableRuntimeOptions({
      PLAYABLE_HOST: "0.0.0.0",
      PLAYABLE_BROWSER_PORT: "10000",
      PLAYABLE_TRANSPORT_BASE_URL: "/transport",
      PLAYABLE_TRANSPORT_PROXY_TARGET: "wisdomtree-game-api:10000",
      PLAYABLE_TICK_MS: "150",
      PLAYABLE_MAX_TICKS: "260",
      PLAYABLE_ROOM_ID: "render-room",
    });

    expect(options).toEqual({
      host: "0.0.0.0",
      browserPort: 10000,
      transportPort: 0,
      transportBaseUrl: "/transport",
      transportProxyTarget: "wisdomtree-game-api:10000",
      tickMs: 150,
      maxTicks: 260,
      roomId: "render-room",
      startLocalTransport: false,
    });
  });

  it("defaults to local transport when no external transport base url is configured", () => {
    const options = resolveBrowserPlayableRuntimeOptions({
      PLAYABLE_HOST: "127.0.0.1",
      PLAYABLE_BROWSER_PORT: "0",
      PLAYABLE_TRANSPORT_PORT: "4310",
    });

    expect(options).toEqual({
      host: "127.0.0.1",
      browserPort: 0,
      transportPort: 4310,
      transportBaseUrl: null,
      transportProxyTarget: null,
      tickMs: 120,
      maxTicks: 220,
      roomId: expect.stringMatching(/^browser-room-/),
      startLocalTransport: true,
    });
  });
});
