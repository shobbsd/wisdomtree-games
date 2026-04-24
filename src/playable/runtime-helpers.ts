import type { PlayerSnapshot } from "../types.js";

export function chooseBotThrust(player: PlayerSnapshot, groundHeight: number): number {
  if (player.isEliminated || !player.connected) {
    return 0;
  }

  const clearance = player.height - groundHeight;

  if (clearance < 1 || player.velocity < -0.25) {
    return 1;
  }

  if (clearance > 2.5 && player.velocity > 0) {
    return -0.25;
  }

  return 0.35;
}

export function shouldCompleteRound(players: PlayerSnapshot[], tickCount: number, maxTicks: number): boolean {
  if (tickCount >= maxTicks) {
    return true;
  }

  return players.length > 0 && players.every((player) => player.isEliminated);
}
