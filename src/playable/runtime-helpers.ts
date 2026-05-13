import type { PlatformSnapshot, PlayerSnapshot } from "../types.js";

export interface BotWorldSnapshot {
  tick: number;
  groundHeight: number;
  platforms: Pick<PlatformSnapshot, "height" | "centerX">[];
}

export interface BotIntent {
  thrust: number;
  horizontal: number;
  jumpPressed: boolean;
}

const IDLE_BOT_INTENT: BotIntent = { thrust: 0, horizontal: 0, jumpPressed: false };
const PLATFORM_HEIGHT_CLEARANCE = 0.35;
const HORIZONTAL_DEADZONE = 0.12;

export function chooseBotIntent(player: PlayerSnapshot | undefined, world: BotWorldSnapshot): BotIntent {
  if (!player || player.isEliminated || !player.connected) {
    return IDLE_BOT_INTENT;
  }

  const nextPlatform = world.platforms
    .filter((platform) => platform.height > player.height + PLATFORM_HEIGHT_CLEARANCE)
    .sort((left, right) => left.height - right.height)[0];

  const horizontal = nextPlatform
    ? horizontalToward(player.x, nextPlatform.centerX)
    : Math.sin(world.tick * 0.12) >= 0
      ? 0.45
      : -0.45;
  const jumpPressed =
    player.grounded && (Boolean(nextPlatform) || player.height - world.groundHeight < 1.1);

  return { thrust: 0, horizontal, jumpPressed };
}

export function shouldCompleteRound(players: PlayerSnapshot[], tickCount: number, maxTicks: number): boolean {
  if (tickCount >= maxTicks) {
    return true;
  }

  return players.length > 0 && players.every((player) => player.isEliminated);
}

function horizontalToward(fromX: number, toX: number): number {
  const delta = toX - fromX;
  if (Math.abs(delta) <= HORIZONTAL_DEADZONE) {
    return 0;
  }
  return delta > 0 ? 1 : -1;
}
