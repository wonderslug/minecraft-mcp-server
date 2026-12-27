import { z } from "zod";
import mineflayer from 'mineflayer';
import minecraftData from 'minecraft-data';
import { ToolFactory } from '../tool-factory.js';
import { walkWithinReach } from './interaction-utils.js';

// Never eaten unless asked for by name: harmful, or too valuable to waste.
const FOODS_TO_AVOID = new Set([
  'rotten_flesh', 'spider_eye', 'poisonous_potato', 'pufferfish', 'chicken', 'suspicious_stew',
  'chorus_fruit', 'golden_apple', 'enchanted_golden_apple'
]);

interface InventoryItem {
  name: string;
  count: number;
  slot: number;
}

export function registerInventoryTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {
  factory.registerTool(
    "list-inventory",
    "List all items in the bot's inventory",
    {},
    async () => {
      const bot = getBot();
      const items = bot.inventory.items();
      const itemList: InventoryItem[] = items.map((item) => ({
        name: item.name,
        count: item.count,
        slot: item.slot
      }));

      if (items.length === 0) {
        return factory.createResponse("Inventory is empty");
      }

      let inventoryText = `Found ${items.length} items in inventory:\n\n`;
      itemList.forEach(item => {
        inventoryText += `- ${item.name} (x${item.count}) in slot ${item.slot}\n`;
      });

      return factory.createResponse(inventoryText);
    }
  );

  factory.registerTool(
    "find-item",
    "Find a specific item in the bot's inventory",
    {
      nameOrType: z.string().describe("Name or type of item to find")
    },
    async ({ nameOrType }) => {
      const bot = getBot();
      const items = bot.inventory.items();
      const item = items.find((item) =>
        item.name.includes(nameOrType.toLowerCase())
      );

      if (item) {
        return factory.createResponse(`Found ${item.count} ${item.name} in inventory (slot ${item.slot})`);
      } else {
        return factory.createResponse(`Couldn't find any item matching '${nameOrType}' in inventory`);
      }
    }
  );

  factory.registerTool(
    "equip-item",
    "Equip a specific item",
    {
      itemName: z.string().describe("Name of the item to equip"),
      destination: z.string().optional().describe("Where to equip the item (default: 'hand')")
    },
    async ({ itemName, destination = 'hand' }) => {
      const bot = getBot();
      const items = bot.inventory.items();
      const item = items.find((item) =>
        item.name.includes(itemName.toLowerCase())
      );

      if (!item) {
        return factory.createResponse(`Couldn't find any item matching '${itemName}' in inventory`);
      }

      await bot.equip(item, destination as mineflayer.EquipmentDestination);
      return factory.createResponse(`Equipped ${item.name} to ${destination}`);
    }
  );

  factory.registerTool(
    "eat",
    "Eat food from the inventory. This replaces the held item, so re-equip any weapon or tool afterwards",
    {
      itemName: z.string().trim().min(1).optional().describe("Food to eat (default: the most filling safe food)")
    },
    async ({ itemName }: { itemName?: string }) => {
      const bot = getBot();
      const { foodsByName } = minecraftData(bot.version);
      // minecraft-data also lists fish buckets as food
      const foods = bot.inventory.items().filter((item) => foodsByName[item.name] && !item.name.endsWith('_bucket'));

      const wanted = itemName?.toLowerCase();
      const food = wanted
        ? foods.find((item) => item.name === wanted) ?? foods.find((item) => item.name.includes(wanted))
        : foods
          .filter((item) => !FOODS_TO_AVOID.has(item.name))
          .sort((a, b) => foodsByName[b.name].foodPoints - foodsByName[a.name].foodPoints)[0];

      if (!food) {
        return factory.createResponse(wanted ? `No food matching '${itemName}' in inventory` : 'No safe food in inventory');
      }

      await bot.equip(food, 'hand');
      await bot.consume();
      return factory.createResponse(`Ate ${food.name}`);
    }
  );

  factory.registerTool(
    "drop-item",
    "Drop items from the inventory, optionally walking over to a player to hand them over",
    {
      itemName: z.string().trim().min(1).describe("Exact item name"),
      count: z.coerce.number().int().positive().optional().describe("How many to drop (default: all)"),
      toPlayer: z.string().min(1).optional().describe("Exact username of the player to give the items to")
    },
    async ({ itemName, count, toPlayer }: { itemName: string; count?: number; toPlayer?: string }) => {
      const bot = getBot();
      const matches = bot.inventory.items().filter((item) => item.name === itemName.toLowerCase());
      if (matches.length === 0) {
        return factory.createResponse(`No ${itemName} in inventory`);
      }

      if (toPlayer) {
        const player = bot.players[toPlayer]?.entity;
        if (!player) {
          return factory.createResponse(`The bot can't see ${toPlayer}, so nothing was dropped`);
        }
        await walkWithinReach(bot, player.position);
        await bot.lookAt(player.position.offset(0, 1, 0), true);
      }

      const available = matches.reduce((total, item) => total + item.count, 0);
      const amount = Math.min(count ?? available, available);
      await bot.toss(matches[0].type, null, amount);
      return factory.createResponse(`Dropped ${amount} ${matches[0].name}${toPlayer ? ` for ${toPlayer}` : ''}`);
    }
  );
}
