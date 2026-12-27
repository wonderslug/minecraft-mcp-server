import mineflayer from 'mineflayer';
import { ToolFactory } from '../tool-factory.js';

export function registerGameStateTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {
  factory.registerTool(
    "detect-gamemode",
    "Detect the gamemode on game",
    {},
    async () => {
      const bot = getBot();
      return factory.createResponse(`Bot gamemode: "${bot.game.gameMode}"`);
    }
  );

  factory.registerTool(
    "get-status",
    "Get the bot's health, food, held item, time of day and weather",
    {},
    async () => {
      const bot = getBot();
      const { day, timeOfDay, isDay } = bot.time;
      const weather = !bot.isRaining ? 'clear' : bot.thunderState > 0 ? 'thunderstorm' : 'rain';

      return factory.createResponse([
        `Health: ${bot.health}/20`,
        `Food: ${bot.food}/20`,
        `Holding: ${bot.heldItem?.name ?? 'nothing'}`,
        `Time: day ${day}, ${isDay ? 'day' : 'night'} (tick ${timeOfDay} of 24000)`,
        `Weather: ${weather}`,
        `Dimension: ${bot.game.dimension}`,
        `Gamemode: ${bot.game.gameMode}, difficulty: ${bot.game.difficulty}`
      ].join('\n'));
    }
  );
}
