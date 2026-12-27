import type mineflayer from 'mineflayer';
import pathfinderPkg from 'mineflayer-pathfinder';
const { goals } = pathfinderPkg;
import { Vec3 } from 'vec3';

export type Entity = NonNullable<ReturnType<mineflayer.Bot['nearestEntity']>>;

export const REACH = 4;

export const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// Matches names exactly, so 'pig' never means 'zombified_piglin', and players only by username.
export function findTarget(bot: mineflayer.Bot, target: string, maxDistance: number): Entity | null {
  const entity = bot.nearestEntity((candidate) => candidate.type === 'player'
    ? candidate.username === target
    : candidate.name === target.toLowerCase());
  return entity && bot.entity.position.distanceTo(entity.position) <= maxDistance ? entity : null;
}

export async function walkWithinReach(bot: mineflayer.Bot, position: Vec3): Promise<void> {
  if (bot.entity.position.distanceTo(position) > REACH) {
    await bot.pathfinder.goto(new goals.GoalNear(position.x, position.y, position.z, 2));
  }
}

// Using a block or entity may open a window that would block later inventory actions.
export async function settleAndCloseWindow(bot: mineflayer.Bot): Promise<void> {
  await sleep(300);
  if (bot.currentWindow) bot.closeWindow(bot.currentWindow);
}
