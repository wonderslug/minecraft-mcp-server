import sinon from 'sinon';
import { ToolFactory } from '../src/tool-factory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { BotConnection } from '../src/bot-connection.js';
import type mineflayer from 'mineflayer';

type Register = (factory: ToolFactory, getBot: () => mineflayer.Bot) => void;
type ToolResult = { content: { text: string }[]; isError?: boolean };

// Registers tools against a fake bot and returns a function that calls one by name.
export function toolRunner(register: Register, bot: object) {
  const server = { tool: sinon.stub() };
  const connection = { checkConnectionAndReconnect: sinon.stub().resolves({ connected: true }) };
  register(
    new ToolFactory(server as unknown as McpServer, connection as unknown as BotConnection),
    () => bot as mineflayer.Bot
  );
  return async (name: string, args: object = {}): Promise<{ text: string; isError: boolean }> => {
    const call = server.tool.getCalls().find(c => c.args[0] === name);
    if (!call) throw new Error(`Tool ${name} is not registered`);
    const result: ToolResult = await call.args[3](args);
    return { text: result.content[0].text, isError: Boolean(result.isError) };
  };
}
