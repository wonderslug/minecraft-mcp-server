import { ToolFactory } from '../tool-factory.js';
import { BotConnection } from '../bot-connection.js';

export function registerConnectionTools(factory: ToolFactory, connection: BotConnection): void {
  factory.registerTool(
    "disconnect",
    "Leave the Minecraft server and stay off it until the connect tool is used",
    {},
    async () => {
      connection.disconnect();
      return factory.createResponse('Disconnected. The bot will stay off the server until the connect tool is used.');
    },
    false
  );

  factory.registerTool(
    "connect",
    "Join the Minecraft server, or check whether the bot is connected. If a Microsoft sign-in is needed, returns the link and code to show the user",
    {},
    async () => {
      const result = await connection.rejoin();
      if (result.connected) {
        return factory.createResponse('Connected to the Minecraft server.');
      }
      return result.signInRequired
        ? factory.createResponse(result.message!)
        : factory.createErrorResponse(result.message!);
    },
    false
  );
}
