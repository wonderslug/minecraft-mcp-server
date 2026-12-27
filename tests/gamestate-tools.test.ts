import test from 'ava';
import sinon from 'sinon';
import { registerGameStateTools } from '../src/tools/gamestate-tools.js';
import { ToolFactory } from '../src/tool-factory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { BotConnection } from '../src/bot-connection.js';
import type mineflayer from 'mineflayer';

test('registerGameStateTools registers detect-gamemode tool', (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  const mockBot = {} as Partial<mineflayer.Bot>;
  const getBot = () => mockBot as mineflayer.Bot;

  registerGameStateTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const detectGamemodeCall = toolCalls.find(call => call.args[0] === 'detect-gamemode');

  t.truthy(detectGamemodeCall);
  t.is(detectGamemodeCall!.args[1], 'Detect the gamemode on game');
});

test('detect-gamemode returns creative mode', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  
  const mockBot = {
    game: {
      gameMode: 'creative'
    }
  } as Partial<mineflayer.Bot>;
  const getBot = () => mockBot as mineflayer.Bot;

  registerGameStateTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const detectGamemodeCall = toolCalls.find(call => call.args[0] === 'detect-gamemode');
  const executor = detectGamemodeCall!.args[3];

  const result = await executor({});

  t.true(result.content[0].text.includes('creative'));
});

test('detect-gamemode returns survival mode', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  
  const mockBot = {
    game: {
      gameMode: 'survival'
    }
  } as Partial<mineflayer.Bot>;
  const getBot = () => mockBot as mineflayer.Bot;

  registerGameStateTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const detectGamemodeCall = toolCalls.find(call => call.args[0] === 'detect-gamemode');
  const executor = detectGamemodeCall!.args[3];

  const result = await executor({});

  t.true(result.content[0].text.includes('survival'));
});

test('detect-gamemode returns adventure mode', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  
  const mockBot = {
    game: {
      gameMode: 'adventure'
    }
  } as Partial<mineflayer.Bot>;
  const getBot = () => mockBot as mineflayer.Bot;

  registerGameStateTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const detectGamemodeCall = toolCalls.find(call => call.args[0] === 'detect-gamemode');
  const executor = detectGamemodeCall!.args[3];

  const result = await executor({});

  t.true(result.content[0].text.includes('adventure'));
});

function getStatusExecutor(bot: object) {
  const mockServer = { tool: sinon.stub() } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  registerGameStateTools(new ToolFactory(mockServer, mockConnection), () => bot as mineflayer.Bot);
  return (mockServer.tool as sinon.SinonStub).getCalls().find(c => c.args[0] === 'get-status')!.args[3];
}

const statusBot = {
  health: 14.5,
  food: 17,
  isRaining: false,
  thunderState: 0,
  time: { day: 3, timeOfDay: 14000, isDay: false },
  game: { gameMode: 'survival', dimension: 'overworld', difficulty: 'normal' },
  heldItem: { name: 'iron_sword' }
};

test('get-status reports health, food, time and held item', async (t) => {
  const text = (await getStatusExecutor(statusBot)({})).content[0].text;

  t.regex(text, /Health: 14.5\/20/);
  t.regex(text, /Food: 17\/20/);
  t.regex(text, /night.*14000/);
  t.regex(text, /Weather: clear/);
  t.regex(text, /iron_sword/);
  t.regex(text, /overworld/);
});

test('get-status reports thunderstorms and an empty hand', async (t) => {
  const text = (await getStatusExecutor({ ...statusBot, isRaining: true, thunderState: 1, heldItem: null })({})).content[0].text;

  t.regex(text, /Weather: thunderstorm/);
  t.regex(text, /Holding: nothing/);
});
