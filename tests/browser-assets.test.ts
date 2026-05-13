import { access } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { resolveBrowserAssetRequest } from "../src/playable/browser-assets";

describe("browser playable static assets", () => {
  it("resolves bundled Kenney PNG assets with cacheable content metadata", () => {
    const asset = resolveBrowserAssetRequest(
      "/assets/kenney/new-platformer-pack/player/character_green_idle.png",
    );

    expect(asset).toEqual(
      expect.objectContaining({
        contentType: "image/png",
        cacheControl: "public, max-age=86400",
      }),
    );
    expect(asset?.filePath).toContain("/assets/kenney/new-platformer-pack/player/character_green_idle.png");
  });

  it("rejects non-asset and path-traversal requests", () => {
    expect(resolveBrowserAssetRequest("/vendor/phaser.min.js")).toBeNull();
    expect(resolveBrowserAssetRequest("/assets/../package.json")).toBeNull();
    expect(resolveBrowserAssetRequest("/assets/%2e%2e/package.json")).toBeNull();
  });

  it("ships the curated Kenney runtime sprites", async () => {
    const requiredAssets = [
      "../assets/kenney/new-platformer-pack/player/character_green_idle.png",
      "../assets/kenney/new-platformer-pack/player/character_green_walk_a.png",
      "../assets/kenney/new-platformer-pack/player/character_green_walk_b.png",
      "../assets/kenney/new-platformer-pack/player/character_green_jump.png",
      "../assets/kenney/new-platformer-pack/terrain/terrain_grass_horizontal_left.png",
      "../assets/kenney/new-platformer-pack/terrain/terrain_grass_horizontal_middle.png",
      "../assets/kenney/new-platformer-pack/terrain/terrain_grass_horizontal_right.png",
      "../assets/kenney/new-platformer-pack/terrain/terrain_stone_horizontal_middle.png",
      "../assets/kenney/new-platformer-pack/terrain/terrain_dirt_horizontal_middle.png",
      "../assets/kenney/new-platformer-pack/hazard/spikes.png",
      "../assets/kenney/new-platformer-pack/hazard/water.png",
      "../assets/kenney/new-platformer-pack/hazard/water_top.png",
      "../assets/kenney/new-platformer-pack/background/background_color_hills.png",
      "../assets/kenney/new-platformer-pack/background/background_clouds.png",
    ];

    for (const assetPath of requiredAssets) {
      await expect(access(new URL(assetPath, import.meta.url))).resolves.toBeUndefined();
    }
  });
});
