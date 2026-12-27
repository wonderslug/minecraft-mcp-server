import test from 'ava';
import sinon from 'sinon';
import { registerContainerTools } from '../src/tools/container-tools.js';
import { ToolFactory } from '../src/tool-factory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { BotConnection } from '../src/bot-connection.js';
import type mineflayer from 'mineflayer';
import { Vec3 } from 'vec3';

const position = { x: 2, y: 64, z: 0 };

function setup(blockName: string, stored: object[], carried: object[], botX = 0) {
  const mockServer = { tool: sinon.stub() } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const container = {
    containerItems: () => stored,
    deposit: sinon.stub().resolves(),
    withdraw: sinon.stub().resolves(),
    close: sinon.stub()
  };
  const bot = {
    entity: { position: new Vec3(botX, 64, 0) },
    blockAt: sinon.stub().returns({ name: blockName }),
    inventory: { items: () => carried },
    openContainer: sinon.stub().resolves(container),
    pathfinder: { goto: sinon.stub().resolves() }
  };
  registerContainerTools(new ToolFactory(mockServer, mockConnection), () => bot as unknown as mineflayer.Bot);
  const call = (mockServer.tool as sinon.SinonStub).getCalls().find(c => c.args[0] === 'open-container');
  return { bot, container, run: (args: object) => call!.args[3]({ ...position, ...args }) };
}

test('open-container lists contents and closes the container', async (t) => {
  const { bot, container, run } = setup('chest', [{ name: 'iron_ingot', count: 5, type: 1 }], []);

  const result = await run({ action: 'list' });

  t.regex(result.content[0].text, /iron_ingot \(x5\)/);
  t.true(container.close.calledOnce);
  t.false(bot.pathfinder.goto.called);
});

test('open-container walks to a distant container', async (t) => {
  const { bot, run } = setup('barrel', [], [], 20);

  const result = await run({ action: 'list' });

  t.true(bot.pathfinder.goto.calledBefore(bot.openContainer));
  t.regex(result.content[0].text, /empty/);
});

test('open-container withdraws at most what is stored across stacks', async (t) => {
  const stacks = [{ name: 'dirt', count: 64, type: 7 }, { name: 'dirt', count: 10, type: 7 }];
  const { container, run } = setup('chest', stacks, []);

  const result = await run({ action: 'withdraw', itemName: 'dirt', count: 100 });

  t.deepEqual(container.withdraw.firstCall.args, [7, null, 74]);
  t.regex(result.content[0].text, /Withdrew 74 dirt/);
});

test('open-container deposits the requested count', async (t) => {
  const { container, run } = setup('white_shulker_box', [], [{ name: 'oak_log', count: 12, type: 9 }]);

  const result = await run({ action: 'deposit', itemName: 'oak_log', count: 5 });

  t.deepEqual(container.deposit.firstCall.args, [9, null, 5]);
  t.regex(result.content[0].text, /Deposited 5 oak_log/);
});

test('open-container reports a missing item and still closes', async (t) => {
  const { container, run } = setup('chest', [], []);

  const result = await run({ action: 'withdraw', itemName: 'diamond' });

  t.regex(result.content[0].text, /No diamond in the container/);
  t.true(container.close.calledOnce);
});

test('open-container closes the container when a transfer fails', async (t) => {
  const { container, run } = setup('chest', [{ name: 'dirt', count: 1, type: 7 }], []);
  container.withdraw.rejects(new Error('destination full'));

  const result = await run({ action: 'withdraw', itemName: 'dirt' });

  t.true(result.isError);
  t.true(container.close.calledOnce);
});

test('open-container requires an item name for transfers', async (t) => {
  const { bot, run } = setup('chest', [], []);

  const result = await run({ action: 'deposit' });

  t.true(result.isError);
  t.false(bot.openContainer.called);
});

test('open-container rejects blocks Mineflayer cannot open', async (t) => {
  for (const name of ['stone', 'copper_chest']) {
    const { bot, run } = setup(name, [], []);

    const result = await run({ action: 'list' });

    t.regex(result.content[0].text, /No supported container/);
    t.false(bot.openContainer.called);
  }
});
