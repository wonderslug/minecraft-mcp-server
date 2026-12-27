import { z } from "zod";
import type mineflayer from 'mineflayer';
import minecraftData from 'minecraft-data';
import { ToolFactory } from '../tool-factory.js';
import { sleep, type Entity } from './interaction-utils.js';

const WATER_SEARCH_DISTANCE = 8;
// About where the bobber lands when aiming straight at the water
const IDEAL_CAST_DISTANCE = 5;
const CATCH_WAIT_MS = 2000;

export function registerFishingTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {
  factory.registerTool(
    "fish",
    "Fish once in nearby water. Needs a fishing rod and water within 8 blocks",
    {
      timeoutMs: z.coerce.number().int().min(50).optional().describe("Reel in after this long without a bite (default: 45000)")
    },
    async ({ timeoutMs = 45000 }: { timeoutMs?: number }) => {
      const bot = getBot();
      const rod = bot.inventory.items().find((item) => item.name === 'fishing_rod');
      if (!rod) {
        return factory.createResponse('No fishing rod in inventory');
      }

      const castError = (distance: number) => Math.abs(distance - IDEAL_CAST_DISTANCE);
      const [water] = bot.findBlocks({
        matching: minecraftData(bot.version).blocksByName.water.id,
        maxDistance: WATER_SEARCH_DISTANCE,
        count: 256
      })
        .filter((position) => bot.blockAt(position.offset(0, 1, 0))?.name === 'air')
        .sort((a, b) => castError(bot.entity.position.distanceTo(a)) - castError(bot.entity.position.distanceTo(b)));
      if (!water) {
        return factory.createResponse(`No open water found within ${WATER_SEARCH_DISTANCE} blocks`);
      }

      await bot.equip(rod, 'hand');
      await bot.lookAt(water.offset(0.5, 1, 0.5), true);

      let caught: string | null = null;
      const onCollect = (collector: Entity, entity: Entity) => {
        const item = collector === bot.entity ? entity.getDroppedItem() : null;
        if (item) caught = `${item.count} ${item.name}`;
      };
      bot.on('playerCollect', onCollect);

      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const bit = await Promise.race([
          bot.fish().then(() => true),
          new Promise<boolean>((resolve) => {
            timer = setTimeout(() => resolve(false), timeoutMs);
          })
        ]);
        if (!bit) {
          bot.activateItem();
          return factory.createResponse(`Nothing bit within ${timeoutMs}ms`);
        }

        const deadline = Date.now() + CATCH_WAIT_MS;
        while (!caught && Date.now() < deadline) {
          await sleep(100);
        }
        return factory.createResponse(caught ? `Caught ${caught}` : 'Reeled in, but nothing reached the inventory');
      } finally {
        clearTimeout(timer);
        bot.off('playerCollect', onCollect);
      }
    }
  );
}
