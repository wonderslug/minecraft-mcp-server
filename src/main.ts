#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { setupStdioFiltering } from './stdio-filter.js';
import { log } from './logger.js';
import { parseConfig } from './config.js';
import { BotConnection } from './bot-connection.js';
import { ToolFactory } from './tool-factory.js';
import { MessageStore } from './message-store.js';
import { handlePlayerChat, PromptAccess, PromptQueue } from './prompts.js';
import { registerPromptTools } from './tools/prompt-tools.js';
import { registerConnectionTools } from './tools/connection-tools.js';
import { registerPositionTools } from './tools/position-tools.js';
import { registerInventoryTools } from './tools/inventory-tools.js';
import { registerBlockTools } from './tools/block-tools.js';
import { registerEntityTools } from './tools/entity-tools.js';
import { registerChatTools } from './tools/chat-tools.js';
import { registerFlightTools } from './tools/flight-tools.js';
import { registerGameStateTools } from './tools/gamestate-tools.js';
import { registerCraftingTools } from './tools/crafting-tools.js';
import { registerFurnaceTools } from './tools/furnace-tools.js';
import { registerContainerTools } from './tools/container-tools.js';
import { registerTradeTools } from './tools/trade-tools.js';
import { registerFishingTools } from './tools/fishing-tools.js';

process.on('unhandledRejection', (reason) => {
  log('error', `Unhandled rejection: ${reason}`);
});

process.on('uncaughtException', (error) => {
  log('error', `Uncaught exception: ${error}`);
});

async function main() {
  // Parse first: the filter would hide --help output and invalid option errors.
  const config = parseConfig();
  setupStdioFiltering();

  const messageStore = new MessageStore();
  const prompts = new PromptQueue();
  const promptAccess = new PromptAccess(config.promptUsers);

  const connection = new BotConnection(
    config,
    {
      onLog: log,
      onChatMessage: (username, message) => messageStore.addMessage(username, message),
      onPlayerChat: (bot, data) => handlePlayerChat(bot, data, promptAccess, prompts)
    }
  );

  connection.connect();

  const server = new McpServer({
    name: "minecraft-mcp-server",
    version: "2.0.4"
  }, {
    instructions:
      "Controls a Minecraft bot. When setting up, call the connect tool first. " +
      "If any tool says a Microsoft sign-in is required, show the user the link and code from its result exactly as written, " +
      "wait for them to say they have signed in, then call connect again. Never complete the sign-in yourself."
  });

  const factory = new ToolFactory(server, connection);
  const getBot = () => connection.getBot()!;

  registerConnectionTools(factory, connection);
  registerPositionTools(factory, getBot);
  registerInventoryTools(factory, getBot);
  registerBlockTools(factory, getBot);
  registerEntityTools(factory, getBot);
  registerChatTools(factory, getBot, messageStore);
  if (config.promptUsers.length > 0) {
    registerPromptTools(factory, prompts);
  }
  registerFlightTools(factory, getBot);
  registerGameStateTools(factory, getBot);
  registerCraftingTools(factory, getBot);
  registerFurnaceTools(factory, getBot);
  registerContainerTools(factory, getBot);
  registerTradeTools(factory, getBot);
  registerFishingTools(factory, getBot);

  process.stdin.on('end', () => {
    connection.cleanup();
    log('info', 'MCP Client has disconnected. Shutting down...');
    process.exit(0);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  log('error', `Fatal error in main(): ${error}`);
  process.exit(1);
});
