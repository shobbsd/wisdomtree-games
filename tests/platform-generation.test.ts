import { describe, expect, it } from "vitest";

import {
  buildPlatformSnapshot,
  buildVisiblePlatformSnapshots,
  platformIndexForHeight,
} from "../src/core/platform-generation";

const generationConfig = {
  startHeight: 0.8,
  spacing: 1.2,
  baseHalfWidth: 0.18,
};

describe("platform generation", () => {
  it("builds the first rooftop platform deterministically", () => {
    expect(buildPlatformSnapshot({ ...generationConfig, index: 0 })).toEqual({
      id: "platform-0",
      height: 0.8,
      centerX: 0.28,
      halfWidth: 0.207,
      kind: "rooftop",
      variant: "brick-parapet",
    });
  });

  it("builds later platform pattern entries with display metadata", () => {
    expect(buildPlatformSnapshot({ ...generationConfig, index: 3 })).toEqual({
      id: "platform-3",
      height: 4.4,
      centerX: 0.4,
      halfWidth: 0.18,
      kind: "vent",
      variant: "service-vent",
    });
  });

  it("returns visible platforms around the ground and player with metadata", () => {
    const platforms = buildVisiblePlatformSnapshots({
      ...generationConfig,
      groundHeight: 5,
      maxPlayerHeight: 9,
      viewPadding: 2,
    });

    expect(platforms.at(0)?.id).toBe("platform-0");
    expect(platforms.at(-1)?.id).toBe("platform-11");
    expect(platforms.every((platform) => platform.kind.length > 0 && platform.variant.length > 0)).toBe(
      true,
    );
  });

  it("maps heights to deterministic platform indices", () => {
    expect(platformIndexForHeight({ ...generationConfig, height: 0 })).toBe(0);
    expect(platformIndexForHeight({ ...generationConfig, height: 0.8 })).toBe(0);
    expect(platformIndexForHeight({ ...generationConfig, height: 1.99 })).toBe(0);
    expect(platformIndexForHeight({ ...generationConfig, height: 2 })).toBe(1);
    expect(platformIndexForHeight({ ...generationConfig, height: 4.4 })).toBe(3);
  });
});
