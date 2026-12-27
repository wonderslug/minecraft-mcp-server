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
    "Rejoin the Minecraft server after a disconnect",
    {},
    async () => {
      const result = await connection.rejoin();
      return result.connected
        ? factory.createResponse('Connected to the Minecraft server.')
        : factory.createErrorResponse(result.message!);
    },
    false
  );
}
