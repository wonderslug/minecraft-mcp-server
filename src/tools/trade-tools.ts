import { z } from "zod";
import type mineflayer from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';
import { findTarget, walkWithinReach } from './interaction-utils.js';

export function registerTradeTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {
  factory.registerTool(
    "trade",
    "Trade with the nearest villager. Call without tradeNumber to list its offers first",
    {
      tradeNumber: z.coerce.number().int().positive().optional().describe("Number of the offer to accept, from the list"),
      times: z.coerce.number().int().positive().optional().describe("How many times to trade (default: 1)")
    },
    async ({ tradeNumber, times = 1 }: { tradeNumber?: number; times?: number }) => {
      const bot = getBot();
      const entity = findTarget(bot, 'villager', 16);
      if (!entity) {
        return factory.createResponse('No villager found within 16 blocks');
      }

      await walkWithinReach(bot, entity.position);
      const villager = await bot.openVillager(entity);

      try {
        const describe = (trade: mineflayer.VillagerTrade) => {
          const second = trade.hasItem2 ? ` + ${trade.inputItem2!.count} ${trade.inputItem2!.name}` : '';
          return `${trade.realPrice ?? trade.inputItem1.count} ${trade.inputItem1.name}${second} -> ${trade.outputItem.count} ${trade.outputItem.name}`;
        };
        const remaining = (trade: mineflayer.VillagerTrade) =>
          trade.tradeDisabled ? 0 : trade.maximumNbTradeUses - trade.nbTradeUses;

        if (tradeNumber === undefined) {
          const offers = villager.trades.map((trade, index) => `${index + 1}. ${describe(trade)} (${remaining(trade)} left)`);
          return factory.createResponse(`Villager offers:\n\n${offers.join('\n')}`);
        }

        const trade = villager.trades[tradeNumber - 1];
        if (!trade) {
          throw new Error(`There is no offer ${tradeNumber}; this villager has ${villager.trades.length}`);
        }
        if (remaining(trade) < times) {
          throw new Error(`Offer ${tradeNumber} can only be used ${remaining(trade)} more time(s)`);
        }

        const summary = describe(trade);
        await bot.trade(villager, tradeNumber - 1, times);
        return factory.createResponse(`Traded ${times} time(s): ${summary}`);
      } finally {
        villager.close();
      }
    }
  );
}
