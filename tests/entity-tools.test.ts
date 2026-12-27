import test from 'ava';
import sinon from 'sinon';
import { registerEntityTools } from '../src/tools/entity-tools.js';
import { ToolFactory } from '../src/tool-factory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { BotConnection } from '../src/bot-connection.js';
import type mineflayer from 'mineflayer';
import { Vec3 } from 'vec3';
import { EventEmitter } from 'node:events';

test('registerEntityTools registers find-entity tool', (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  const mockBot = {} as Partial<mineflayer.Bot>;
  const getBot = () => mockBot as mineflayer.Bot;

  registerEntityTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const findEntityCall = toolCalls.find(call => call.args[0] === 'find-entity');

  t.truthy(findEntityCall);
  t.is(findEntityCall!.args[1], 'Find the nearest entity of a specific type');
});

test('find-entity returns entity when found', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);

  const mockEntity = {
    name: 'zombie',
    type: 'mob',
    position: new Vec3(5, 64, 8)
  };
  const mockBot = {
    entity: {
      position: new Vec3(0, 64, 0)
    },
    nearestEntity: sinon.stub().returns(mockEntity)
  } as unknown as mineflayer.Bot;
  const getBot = () => mockBot;

  registerEntityTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const findEntityCall = toolCalls.find(call => call.args[0] === 'find-entity');
  const executor = findEntityCall!.args[3];

  const result = await executor({ type: 'zombie', maxDistance: 16 });

  t.true(result.content[0].text.includes('zombie'));
  t.true(result.content[0].text.includes('5'));
  t.true(result.content[0].text.includes('64'));
  t.true(result.content[0].text.includes('8'));
});

test('find-entity returns not found when entity too far', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  
  const mockEntity = {
    name: 'zombie',
    type: 'mob',
    position: new Vec3(100, 64, 100)
  };
  const mockBot = {
    entity: {
      position: new Vec3(0, 64, 0)
    },
    nearestEntity: sinon.stub().returns(mockEntity)
  } as unknown as mineflayer.Bot;
  const getBot = () => mockBot;

  registerEntityTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const findEntityCall = toolCalls.find(call => call.args[0] === 'find-entity');
  const executor = findEntityCall!.args[3];

  const result = await executor({ type: 'zombie', maxDistance: 16 });

  t.true(result.content[0].text.includes('No zombie found within 16 blocks'));
});

test('find-entity returns not found when no entity exists', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  
  const mockBot = {
    entity: {
      position: new Vec3(0, 64, 0)
    },
    nearestEntity: sinon.stub().returns(null)
  } as unknown as mineflayer.Bot;
  const getBot = () => mockBot;

  registerEntityTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const findEntityCall = toolCalls.find(call => call.args[0] === 'find-entity');
  const executor = findEntityCall!.args[3];

  const result = await executor({ type: 'zombie', maxDistance: 16 });

  t.true(result.content[0].text.includes('No zombie found'));
});

test('find-entity handles player type', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  
  const mockEntity = {
    username: 'TestPlayer',
    type: 'player',
    position: new Vec3(5, 64, 5)
  };
  const mockBot = {
    entity: {
      position: new Vec3(0, 64, 0)
    },
    nearestEntity: sinon.stub().returns(mockEntity)
  } as unknown as mineflayer.Bot;
  const getBot = () => mockBot;

  registerEntityTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const findEntityCall = toolCalls.find(call => call.args[0] === 'find-entity');
  const executor = findEntityCall!.args[3];

  const result = await executor({ type: 'player', maxDistance: 16 });

  t.true(result.content[0].text.includes('TestPlayer'));
});

test('find-entity searches any entity when type not specified', async (t) => {
  const mockServer = {
    tool: sinon.stub()
  } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const factory = new ToolFactory(mockServer, mockConnection);
  
  const mockEntity = {
    name: 'cow',
    type: 'mob',
    position: new Vec3(5, 64, 5)
  };
  const mockBot = {
    entity: {
      position: new Vec3(0, 64, 0)
    },
    nearestEntity: sinon.stub().returns(mockEntity)
  } as unknown as mineflayer.Bot;
  const getBot = () => mockBot;

  registerEntityTools(factory, getBot);

  const toolCalls = (mockServer.tool as sinon.SinonStub).getCalls();
  const findEntityCall = toolCalls.find(call => call.args[0] === 'find-entity');
  const executor = findEntityCall!.args[3];

  const result = await executor({ maxDistance: 16 });

  t.true(result.content[0].text.includes('cow'));
});

// Runs attack-entity against a fake bot on a fake clock. nearestEntity applies the tool's own filter.
function setupAttack(entities: Record<string, unknown>[]) {
  const clock = sinon.useFakeTimers();
  const mockServer = { tool: sinon.stub() } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0, 64, 0) },
    nearestEntity: (match: (entity: unknown) => boolean) => entities.find(match) ?? null,
    attack: sinon.stub(),
    lookAt: sinon.stub().resolves(),
    pathfinder: { setGoal: sinon.stub() }
  });
  const state = { current: bot as unknown };
  registerEntityTools(new ToolFactory(mockServer, mockConnection), () => state.current as mineflayer.Bot);
  const call = (mockServer.tool as sinon.SinonStub).getCalls().find(c => c.args[0] === 'attack-entity');
  return { clock, bot, state, attack: (args: object) => call!.args[3](args) };
}

function makeEntity(name: string, x: number, extra: object = {}) {
  return { name, type: 'hostile', height: 1.95, isValid: true, position: new Vec3(x, 64, 0), ...extra };
}

test.afterEach.always(() => {
  sinon.restore();
});

test.serial('attack-entity hits with a cooldown until the target dies', async (t) => {
  const zombie = makeEntity('zombie', 2);
  const { clock, bot, attack } = setupAttack([zombie]);
  bot.attack.callsFake(() => {
    if (bot.attack.callCount === 3) bot.emit('entityDead', zombie);
  });

  const pending = attack({ target: 'zombie' });
  await clock.tickAsync(500);
  t.is(bot.attack.callCount, 1);
  await clock.tickAsync(5000);
  const result = await pending;

  t.is(bot.attack.callCount, 3);
  t.is(bot.attack.firstCall.args[0], zombie);
  t.regex(result.content[0].text, /Killed zombie.*3 hits/);
  t.is(bot.pathfinder.setGoal.lastCall.args[0], null);
  t.is(bot.listenerCount('entityDead'), 0);
});

test.serial('attack-entity follows a distant target and does not hit out of reach', async (t) => {
  const zombie = makeEntity('zombie', 10);
  const { clock, bot, attack } = setupAttack([zombie]);

  const pending = attack({ target: 'zombie', timeoutMs: 5000 });
  await clock.tickAsync(2000);
  t.true(bot.pathfinder.setGoal.calledOnce);
  t.is(bot.attack.callCount, 0);

  zombie.position = new Vec3(2, 64, 0);
  await clock.tickAsync(4000);
  const result = await pending;

  t.true(bot.attack.called);
  t.true(result.isError);
  t.regex(result.content[0].text, /timed out/i);
  t.is(bot.pathfinder.setGoal.lastCall.args[0], null);
});

test.serial('attack-entity matches entity names exactly', async (t) => {
  const { bot, attack } = setupAttack([makeEntity('zombified_piglin', 2)]);

  const result = await attack({ target: 'pig' });

  t.is(bot.attack.callCount, 0);
  t.regex(result.content[0].text, /No pig found/);
});

test.serial('attack-entity only targets a player by exact username', async (t) => {
  const player = makeEntity('player', 2, { type: 'player', username: 'Steve' });
  const { clock, bot, attack } = setupAttack([player]);

  const generic = await attack({ target: 'player' });
  t.regex(generic.content[0].text, /No player found/);
  t.is(bot.attack.callCount, 0);

  const pending = attack({ target: 'Steve', timeoutMs: 1000 });
  await clock.tickAsync(2000);
  await pending;
  t.is(bot.attack.firstCall.args[0], player);
});

test.serial('attack-entity ignores targets beyond maxDistance', async (t) => {
  const { bot, attack } = setupAttack([makeEntity('zombie', 20)]);

  const result = await attack({ target: 'zombie' });

  t.regex(result.content[0].text, /No zombie found within 16 blocks/);
  t.is(bot.pathfinder.setGoal.callCount, 0);
});

test.serial('attack-entity stops when the target disappears', async (t) => {
  const zombie = makeEntity('zombie', 2);
  const { clock, attack } = setupAttack([zombie]);

  const pending = attack({ target: 'zombie' });
  await clock.tickAsync(200);
  zombie.isValid = false;
  await clock.tickAsync(1000);

  t.regex((await pending).content[0].text, /Lost track of zombie/);
});

test.serial('attack-entity stops when the bot dies', async (t) => {
  const { clock, bot, attack } = setupAttack([makeEntity('zombie', 2)]);

  const pending = attack({ target: 'zombie' });
  await clock.tickAsync(200);
  bot.emit('death');
  await clock.tickAsync(1000);
  const result = await pending;

  t.true(result.isError);
  t.regex(result.content[0].text, /bot died/i);
});

test.serial('attack-entity stops when the connection is replaced', async (t) => {
  const { clock, state, attack } = setupAttack([makeEntity('zombie', 2)]);

  const pending = attack({ target: 'zombie' });
  await clock.tickAsync(200);
  state.current = null;
  await clock.tickAsync(1000);
  const result = await pending;

  t.true(result.isError);
  t.regex(result.content[0].text, /disconnected/i);
});

test('find-entity type mob matches hostile mobs and animals but not items', async (t) => {
  for (const [type, found] of [['hostile', true], ['animal', true], ['water_creature', true], ['other', false], ['player', false]] as const) {
    const mockServer = { tool: sinon.stub() } as unknown as McpServer;
    const mockConnection = {
      checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
    } as unknown as BotConnection;
    const candidate = makeEntity('thing', 2, { type });
    const bot = {
      entity: { position: new Vec3(0, 64, 0) },
      nearestEntity: (match: (entity: unknown) => boolean) => match(candidate) ? candidate : null
    };
    registerEntityTools(new ToolFactory(mockServer, mockConnection), () => bot as unknown as mineflayer.Bot);
    const call = (mockServer.tool as sinon.SinonStub).getCalls().find(c => c.args[0] === 'find-entity');

    const result = await call!.args[3]({ type: 'mob' });

    t.is(result.content[0].text.startsWith('Found'), found, type);
  }
});

function setupCollect(entities: ReturnType<typeof makeEntity>[]) {
  const clock = sinon.useFakeTimers();
  const mockServer = { tool: sinon.stub() } as unknown as McpServer;
  const mockConnection = {
    checkConnectionAndReconnect: sinon.stub().resolves({ connected: true })
  } as unknown as BotConnection;
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0, 64, 0) },
    nearestEntity: (match: (entity: unknown) => boolean) => entities.find(match) ?? null,
    pathfinder: { goto: sinon.stub().resolves(), setGoal: sinon.stub() }
  });
  registerEntityTools(new ToolFactory(mockServer, mockConnection), () => bot as unknown as mineflayer.Bot);
  const call = (mockServer.tool as sinon.SinonStub).getCalls().find(c => c.args[0] === 'collect-items');
  const pickUp = (entity: ReturnType<typeof makeEntity>) => {
    bot.emit('playerCollect', bot.entity, entity);
    entity.isValid = false;
  };
  return { clock, bot, pickUp, collect: call!.args[3] };
}

function makeDrop(name: string, count: number, x: number) {
  return makeEntity('item', x, { type: 'other', getDroppedItem: () => ({ name, count }) });
}

test.serial('collect-items walks to each drop and reports what was picked up', async (t) => {
  const drops = [makeDrop('oak_log', 2, 3), makeDrop('stick', 1, 5)];
  const { clock, bot, pickUp, collect } = setupCollect([makeEntity('zombie', 1), ...drops]);
  bot.pathfinder.goto.callsFake(async () => pickUp(drops[bot.pathfinder.goto.callCount - 1]));

  const pending = collect({});
  await clock.tickAsync(5000);
  const result = await pending;

  t.is(bot.pathfinder.goto.callCount, 2);
  t.regex(result.content[0].text, /Collected 2 oak_log, 1 stick/);
  t.is(bot.listenerCount('playerCollect'), 0);
});

test.serial('collect-items filters by item name', async (t) => {
  const drops = [makeDrop('dirt', 1, 3), makeDrop('oak_log', 1, 5)];
  const { clock, bot, pickUp, collect } = setupCollect(drops);
  bot.pathfinder.goto.callsFake(async () => pickUp(drops[1]));

  const pending = collect({ itemName: 'oak_log' });
  await clock.tickAsync(5000);

  t.regex((await pending).content[0].text, /Collected 1 oak_log/);
  t.true(bot.pathfinder.goto.calledOnce);
});

test.serial('collect-items skips drops it cannot reach', async (t) => {
  const { clock, bot, collect } = setupCollect([makeDrop('oak_log', 1, 3)]);
  bot.pathfinder.goto.rejects(new Error('No path to the goal!'));

  const pending = collect({});
  await clock.tickAsync(5000);

  t.regex((await pending).content[0].text, /could not pick up 1/i);
  t.true(bot.pathfinder.goto.calledOnce);
});

test.serial('collect-items stops walking at the timeout', async (t) => {
  const { clock, bot, collect } = setupCollect([makeDrop('oak_log', 1, 3)]);
  bot.pathfinder.goto.returns(new Promise(() => {}));

  const pending = collect({ timeoutMs: 1000 });
  await clock.tickAsync(2000);

  t.regex((await pending).content[0].text, /could not pick up 1/i);
  t.is(bot.pathfinder.setGoal.lastCall.args[0], null);
});

test.serial('collect-items says when nothing is on the ground', async (t) => {
  const { collect } = setupCollect([makeEntity('zombie', 1), makeDrop('oak_log', 1, 40)]);

  t.regex((await collect({})).content[0].text, /No dropped items found within 16 blocks/);
});
