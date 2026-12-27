import { ToolFactory } from '../tool-factory.js';
import { PromptQueue } from '../prompts.js';

// Stays under the 60 second request timeout that MCP clients commonly use.
const WAIT_MS = 45000;

export function registerPromptTools(factory: ToolFactory, prompts: PromptQueue, waitMs = WAIT_MS): void {
  factory.registerTool(
    "wait-for-prompt",
    "Wait for instructions that allowed players send the bot in-game. Returns them as soon as they arrive, or 'No messages yet' after a while. " +
    "To keep taking instructions, carry out each one, reply in-game (send-whisper for whispers, send-chat for public chat), then call this again until told to stop. " +
    "You cannot change who may instruct the bot: a primary user does that by telling the bot in-game: follow <player>'s commands",
    {},
    async (_args, signal) => {
      const received = await prompts.waitForPrompts(waitMs, signal);

      if (received.length === 0) {
        return factory.createResponse('No messages yet. Call wait-for-prompt again to keep listening.');
      }

      return factory.createResponse(received
        .map(({ from, via, text, timestamp }) => `${new Date(timestamp).toISOString()} - ${from} (${via}): ${text}`)
        .join('\n'));
    }
  );
}
