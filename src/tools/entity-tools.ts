import { z } from "zod";
import type { Bot } from 'mineflayer';
import pathfinderPkg from 'mineflayer-pathfinder';
const { goals } = pathfinderPkg;
import { ToolFactory } from '../tool-factory.js';
import { findTarget, REACH, settleAndCloseWindow, sleep, walkWithinReach, type Entity } from './interaction-utils.js';

// Mineflayer has no single 'mob' type: a zombie is 'hostile' and a cow is 'animal'.
const MOB_TYPES = new Set<string>(['mob', 'hostile', 'animal', 'passive', 'ambient', 'water_creature']);

// Fresh drops can't be picked up for a moment, two seconds if a player threw them.
const PICKUP_WAIT_MS = 2500;

const ATTACK_REACH = 3;
// Long enough for swords and most axes to recharge to full damage.
const ATTACK_COOLDOWN_MS = 1000;
const POLL_MS = 100;

const MAX_LISTED = 30;

export function registerEntityTools(factory: ToolFactory, getBot: () => Bot): void {
  factory.registerTool(
    "find-entity",
    "Find the nearest entity of a specific type",
    {
      type: z.string().optional().describe("Type of entity to find (empty for any entity)"),
      maxDistance: z.coerce.number().finite().optional().describe("Maximum search distance (default: 16)")
    },
    async ({ type = '', maxDistance = 16 }) => {
      const bot = getBot();
      const entityFilter = (entity: Entity) => {
        if (!type) return true;
        if (type === 'player') return entity.type === 'player';
        if (type === 'mob') return MOB_TYPES.has(entity.type);
        return Boolean(entity.name && entity.name.includes(type.toLowerCase()));
      };

      const entity = bot.nearestEntity(entityFilter);

      if (!entity || bot.entity.position.distanceTo(entity.position) > maxDistance) {
        return factory.createResponse(`No ${type || 'entity'} found within ${maxDistance} blocks`);
      }

      const entityName = entity.name || (entity as { username?: string }).username || entity.type;
      return factory.createResponse(`Found ${entityName} at position (${Math.floor(entity.position.x)}, ${Math.floor(entity.position.y)}, ${Math.floor(entity.position.z)})`);
    }
  );

  factory.registerTool(
    "attack-entity",
    "Chase and attack the nearest matching entity until it dies. Uses the currently held item, so equip a weapon first",
    {
      target: z.string().min(1).describe("Exact entity name (e.g. 'zombie'), or a player's exact username"),
      maxDistance: z.coerce.number().finite().optional().describe("Maximum distance to look for the target (default: 16)"),
      timeoutMs: z.coerce.number().int().min(50).optional().describe("Give up after this many milliseconds (default: 30000)")
    },
    async ({ target, maxDistance = 16, timeoutMs = 30000 }: { target: string; maxDistance?: number; timeoutMs?: number }) => {
      const bot = getBot();
      const entity = findTarget(bot, target, maxDistance);

      if (!entity) {
        return factory.createResponse(`No ${target} found within ${maxDistance} blocks`);
      }

      let hits = 0;
      let targetDied = false;
      let botDied = false;
      const onEntityDead = (dead: Entity) => {
        if (dead === entity) targetDied = true;
      };
      const onBotDeath = () => {
        botDied = true;
      };
      bot.on('entityDead', onEntityDead);
      bot.on('death', onBotDeath);

      const deadline = Date.now() + timeoutMs;
      let nextHitAt = 0;

      try {
        bot.pathfinder.setGoal(new goals.GoalFollow(entity, 2), true);

        while (Date.now() < deadline) {
          if (targetDied) return factory.createResponse(`Killed ${target} with ${hits} hits`);
          if (botDied) throw new Error(`The bot died while attacking ${target}`);
          if (getBot() !== bot) throw new Error(`The bot disconnected while attacking ${target}`);
          if (!entity.isValid) return factory.createResponse(`Lost track of ${target} after ${hits} hits`);

          if (Date.now() >= nextHitAt && bot.entity.position.distanceTo(entity.position) <= ATTACK_REACH) {
            await bot.lookAt(entity.position.offset(0, entity.height / 2, 0), true);
            hits++;
            nextHitAt = Date.now() + ATTACK_COOLDOWN_MS;
            bot.attack(entity);
          }
          await sleep(POLL_MS);
        }

        throw new Error(`Attack on ${target} timed out after ${timeoutMs}ms and ${hits} hits`);
      } finally {
        bot.off('entityDead', onEntityDead);
        bot.off('death', onBotDeath);
        bot.pathfinder.setGoal(null);
      }
    }
  );

  factory.registerTool(
    "collect-items",
    "Walk to dropped items nearby and pick them up",
    {
      itemName: z.string().trim().min(1).optional().describe("Only collect items whose name contains this (default: everything)"),
      maxDistance: z.coerce.number().finite().optional().describe("Maximum distance from the starting position (default: 16)"),
      timeoutMs: z.coerce.number().int().min(50).optional().describe("Stop after this many milliseconds (default: 30000)")
    },
    async ({ itemName, maxDistance = 16, timeoutMs = 30000 }: { itemName?: string; maxDistance?: number; timeoutMs?: number }) => {
      const bot = getBot();
      const start = bot.entity.position.clone();
      const deadline = Date.now() + timeoutMs;
      const tried = new Set<Entity>();
      const collected = new Map<string, number>();
      let missed = 0;

      const nextDrop = () => bot.nearestEntity((entity) => entity.name === 'item'
        && !tried.has(entity)
        && start.distanceTo(entity.position) <= maxDistance
        && (!itemName || Boolean(entity.getDroppedItem()?.name.includes(itemName.toLowerCase()))));

      const onCollect = (collector: Entity, entity: Entity) => {
        const item = collector === bot.entity ? entity.getDroppedItem() : null;
        if (item) collected.set(item.name, (collected.get(item.name) ?? 0) + item.count);
      };
      bot.on('playerCollect', onCollect);

      try {
        for (let drop = nextDrop(); drop && Date.now() < deadline && getBot() === bot; drop = nextDrop()) {
          tried.add(drop);
          const { x, y, z } = drop.position;
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            await Promise.race([
              bot.pathfinder.goto(new goals.GoalBlock(x, y, z)),
              new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('Timed out')), deadline - Date.now());
              })
            ]);
            const waitUntil = Math.min(deadline, Date.now() + PICKUP_WAIT_MS);
            while (drop.isValid && Date.now() < waitUntil) {
              await sleep(POLL_MS);
            }
          } catch {
            // Unreachable or out of time: counted as missed below
          } finally {
            clearTimeout(timer);
          }
          if (drop.isValid) missed++;
        }
      } finally {
        bot.off('playerCollect', onCollect);
        bot.pathfinder.setGoal(null);
      }

      if (tried.size === 0) {
        return factory.createResponse(`No dropped items${itemName ? ` matching '${itemName}'` : ''} found within ${maxDistance} blocks`);
      }

      const summary = [...collected].map(([name, count]) => `${count} ${name}`).join(', ') || 'nothing';
      return factory.createResponse(`Collected ${summary}${missed ? `. Could not pick up ${missed} item stack(s)` : ''}`);
    }
  );

  factory.registerTool(
    "list-entities",
    "List nearby mobs, players, dropped items and other entities, nearest first",
    {
      maxDistance: z.coerce.number().finite().optional().describe("Maximum distance (default: 16)")
    },
    async ({ maxDistance = 16 }: { maxDistance?: number }) => {
      const bot = getBot();
      const nearby = Object.values(bot.entities)
        .filter((entity) => entity !== bot.entity)
        .map((entity) => ({ entity, distance: bot.entity.position.distanceTo(entity.position) }))
        .filter(({ distance }) => distance <= maxDistance)
        .sort((a, b) => a.distance - b.distance);

      if (nearby.length === 0) {
        return factory.createResponse(`No entities found within ${maxDistance} blocks`);
      }

      const lines = nearby.slice(0, MAX_LISTED).map(({ entity, distance }) => {
        const item = entity.name === 'item' ? entity.getDroppedItem() : null;
        const label = entity.type === 'player' ? `player ${entity.username}`
          : item ? `dropped ${item.count} ${item.name}`
            : entity.name ?? entity.type;
        const { x, y, z } = entity.position.floored();
        return `- ${label} at (${x}, ${y}, ${z}), ${distance.toFixed(1)} blocks away`;
      });
      const hidden = nearby.length - lines.length;
      return factory.createResponse(
        `Found ${nearby.length} entities:\n\n${lines.join('\n')}${hidden > 0 ? `\n...and ${hidden} more` : ''}`
      );
    }
  );

  factory.registerTool(
    "use-entity",
    "Right-click the nearest matching entity with the held item, e.g. feed or shear an animal, or board a boat. Use the trade tool for villagers",
    {
      target: z.string().min(1).describe("Exact entity name (e.g. 'cow' or 'oak_boat'), or a player's exact username"),
      maxDistance: z.coerce.number().finite().optional().describe("Maximum distance to look for the target (default: 16)")
    },
    async ({ target, maxDistance = 16 }: { target: string; maxDistance?: number }) => {
      const bot = getBot();
      const entity = findTarget(bot, target, maxDistance);
      if (!entity) {
        return factory.createResponse(`No ${target} found within ${maxDistance} blocks`);
      }

      await walkWithinReach(bot, entity.position);
      if (bot.entity.position.distanceTo(entity.position) > REACH) {
        throw new Error(`${target} moved out of reach`);
      }

      await bot.activateEntity(entity);
      await settleAndCloseWindow(bot);
      return factory.createResponse(`Used ${target}`);
    }
  );

  factory.registerTool(
    "dismount",
    "Get off the boat, minecart or animal the bot is riding",
    {},
    async () => {
      // Missing from Mineflayer's types
      const bot = getBot() as Bot & { vehicle?: Entity | null };
      const vehicle = bot.vehicle;
      if (!vehicle) {
        return factory.createResponse('The bot is not riding anything');
      }

      // bot.dismount() sends jump, but since Minecraft 1.21.3 sneaking is what leaves a vehicle
      bot.setControlState('sneak', true);
      await sleep(500);
      bot.setControlState('sneak', false);

      if (bot.vehicle) {
        throw new Error(`Could not get off ${vehicle.name}`);
      }
      return factory.createResponse(`Got off ${vehicle.name}`);
    }
  );
}
