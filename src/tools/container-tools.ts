import { z } from "zod";
import mineflayer from 'mineflayer';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';
import { coerceCoordinates } from './coordinate-utils.js';
import { walkWithinReach } from './interaction-utils.js';

// The blocks bot.openContainer() accepts; copper chests are not supported by Mineflayer yet.
const CONTAINER_BLOCK = /^(chest|trapped_chest|ender_chest|barrel|hopper|dispenser|dropper|(\w+_)?shulker_box)$/;

export function registerContainerTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {
  factory.registerTool(
    "open-container",
    "List, deposit or withdraw items in a chest, barrel, shulker box, hopper, dispenser or dropper",
    {
      x: z.coerce.number().describe("X coordinate"),
      y: z.coerce.number().describe("Y coordinate"),
      z: z.coerce.number().describe("Z coordinate"),
      action: z.enum(['list', 'deposit', 'withdraw']).describe("What to do with the container"),
      itemName: z.string().trim().min(1).optional().describe("Exact item name (required for deposit and withdraw)"),
      count: z.coerce.number().int().positive().optional().describe("How many to move (default: all)")
    },
    async ({ x, y, z, action, itemName, count }: {
      x: number;
      y: number;
      z: number;
      action: 'list' | 'deposit' | 'withdraw';
      itemName?: string;
      count?: number;
    }) => {
      ({ x, y, z } = coerceCoordinates(x, y, z));
      if (action !== 'list' && !itemName) {
        throw new Error(`itemName is required to ${action} items`);
      }

      const bot = getBot();
      const position = new Vec3(x, y, z);
      const block = bot.blockAt(position);
      if (!block || !CONTAINER_BLOCK.test(block.name)) {
        return factory.createResponse(`No supported container found at (${x}, ${y}, ${z})`);
      }

      await walkWithinReach(bot, position);

      const container = await bot.openContainer(block);
      try {
        if (action === 'list') {
          const items = container.containerItems();
          return factory.createResponse(items.length === 0
            ? `The ${block.name} is empty`
            : `The ${block.name} contains:\n\n${items.map((item) => `- ${item.name} (x${item.count})`).join('\n')}`);
        }

        const source = action === 'deposit' ? bot.inventory.items() : container.containerItems();
        const matches = source.filter((item) => item.name === itemName!.toLowerCase());
        if (matches.length === 0) {
          return factory.createResponse(`No ${itemName} in the ${action === 'deposit' ? 'inventory' : 'container'}`);
        }

        const available = matches.reduce((total, item) => total + item.count, 0);
        const amount = Math.min(count ?? available, available);
        await container[action](matches[0].type, null, amount);
        return factory.createResponse(`${action === 'deposit' ? 'Deposited' : 'Withdrew'} ${amount} ${matches[0].name}`);
      } finally {
        container.close();
      }
    }
  );
}
