import test from 'ava';
import sinon from 'sinon';
import { EventEmitter } from 'node:events';
import { Vec3 } from 'vec3';
import { registerBlockTools } from '../src/tools/block-tools.js';
import { registerEntityTools } from '../src/tools/entity-tools.js';
import { registerFishingTools } from '../src/tools/fishing-tools.js';
import { registerInventoryTools } from '../src/tools/inventory-tools.js';
import { registerPositionTools } from '../src/tools/position-tools.js';
import { registerTradeTools } from '../src/tools/trade-tools.js';
import { toolRunner } from './_tool-helper.js';

function makeBot(extra: object = {}) {
  return Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0, 64, 0) },
    pathfinder: { goto: sinon.stub().resolves(), setGoal: sinon.stub() },
    lookAt: sinon.stub().resolves(),
    currentWindow: null as object | null,
    closeWindow: sinon.stub()
  }, extra);
}

function makeEntity(name: string, x: number, extra: object = {}) {
  return { name, type: 'animal', height: 1, isValid: true, position: new Vec3(x, 64, 0), getDroppedItem: () => null, ...extra };
}

const nearest = (entities: object[]) => (match: (entity: unknown) => boolean) => entities.find(match) ?? null;

test.afterEach.always(() => {
  sinon.restore();
});

// list-entities

test('list-entities lists nearby entities nearest first, without the bot itself', async (t) => {
  const bot = makeBot();
  const entities = {
    1: bot.entity,
    2: makeEntity('cow', 8),
    3: makeEntity('player', 3, { type: 'player', username: 'Steve' }),
    4: makeEntity('item', 5, { getDroppedItem: () => ({ name: 'stick', count: 2 }) }),
    5: makeEntity('zombie', 50)
  };
  const { text } = await toolRunner(registerEntityTools, Object.assign(bot, { entities }))('list-entities');

  t.regex(text, /Found 3 entities/);
  t.regex(text, /player Steve[\s\S]*dropped 2 stick[\s\S]*cow/);
  t.notRegex(text, /zombie/);
});

test('list-entities reports when nothing is nearby', async (t) => {
  const { text } = await toolRunner(registerEntityTools, makeBot({ entities: {} }))('list-entities');

  t.regex(text, /No entities found within 16 blocks/);
});

// use-entity and dismount

test('use-entity walks to the target and interacts', async (t) => {
  const cow = makeEntity('cow', 10);
  const bot = makeBot({ nearestEntity: nearest([cow]), activateEntity: sinon.stub().resolves() });
  bot.pathfinder.goto.callsFake(async () => { bot.entity.position = new Vec3(8, 64, 0); });

  const { text } = await toolRunner(registerEntityTools, bot)('use-entity', { target: 'cow' });

  t.is(bot.activateEntity.firstCall.args[0], cow);
  t.regex(text, /Used cow/);
});

test('use-entity fails when the target is still out of reach', async (t) => {
  const bot = makeBot({ nearestEntity: nearest([makeEntity('cow', 10)]), activateEntity: sinon.stub().resolves() });

  const { isError } = await toolRunner(registerEntityTools, bot)('use-entity', { target: 'cow' });

  t.true(isError);
  t.false(bot.activateEntity.called);
});

test('use-entity closes any window it opened', async (t) => {
  const window = {};
  const bot = makeBot({ nearestEntity: nearest([makeEntity('villager', 2)]) });
  Object.assign(bot, { activateEntity: async () => { bot.currentWindow = window; } });

  await toolRunner(registerEntityTools, bot)('use-entity', { target: 'villager' });

  t.true(bot.closeWindow.calledOnceWith(window));
});

test('dismount sneaks to leave the vehicle, then releases sneak', async (t) => {
  const bot = makeBot({ vehicle: { name: 'oak_boat' } as object | null });
  const setControlState = sinon.stub().callsFake(() => { bot.vehicle = null; });

  const { text } = await toolRunner(registerEntityTools, Object.assign(bot, { setControlState }))('dismount');

  t.regex(text, /Got off oak_boat/);
  t.deepEqual(setControlState.args, [['sneak', true], ['sneak', false]]);
});

test('dismount fails if the bot is still riding, and does nothing when on foot', async (t) => {
  const stuck = makeBot({ vehicle: { name: 'oak_boat' }, setControlState: sinon.stub() });
  t.true((await toolRunner(registerEntityTools, stuck)('dismount')).isError);

  const walking = makeBot({ vehicle: null, setControlState: sinon.stub() });
  t.regex((await toolRunner(registerEntityTools, walking)('dismount')).text, /not riding/);
  t.false(walking.setControlState.called);
});

// drop-item

test('drop-item drops at most what is carried', async (t) => {
  const items = [{ name: 'dirt', count: 5, type: 7 }, { name: 'dirt', count: 3, type: 7 }];
  const bot = makeBot({ inventory: { items: () => items }, toss: sinon.stub().resolves() });

  const { text } = await toolRunner(registerInventoryTools, bot)('drop-item', { itemName: 'dirt', count: 50 });

  t.deepEqual(bot.toss.firstCall.args, [7, null, 8]);
  t.regex(text, /Dropped 8 dirt/);
});

test('drop-item walks to and faces the player it gives items to', async (t) => {
  const bot = makeBot({
    inventory: { items: () => [{ name: 'dirt', count: 5, type: 7 }] },
    toss: sinon.stub().resolves(),
    players: { Steve: { entity: makeEntity('player', 10) } }
  });

  await toolRunner(registerInventoryTools, bot)('drop-item', { itemName: 'dirt', count: 1, toPlayer: 'Steve' });

  t.true(bot.pathfinder.goto.calledBefore(bot.lookAt));
  t.true(bot.lookAt.calledBefore(bot.toss));
});

test('drop-item keeps the items when the player is not visible', async (t) => {
  const bot = makeBot({
    inventory: { items: () => [{ name: 'dirt', count: 5, type: 7 }] },
    toss: sinon.stub().resolves(),
    players: {}
  });

  const { text } = await toolRunner(registerInventoryTools, bot)('drop-item', { itemName: 'dirt', toPlayer: 'Steve' });

  t.false(bot.toss.called);
  t.regex(text, /can't see Steve/i);
});

// follow-player

test('follow-player follows dynamically and stop-following clears the goal', async (t) => {
  const steve = makeEntity('player', 10);
  const bot = makeBot({ players: { Steve: { entity: steve } } });
  const run = toolRunner(registerPositionTools, bot);

  await run('follow-player', { username: 'Steve' });
  t.is(bot.pathfinder.setGoal.firstCall.args[0].entity, steve);
  t.true(bot.pathfinder.setGoal.firstCall.args[1]);

  await run('stop-following');
  t.is(bot.pathfinder.setGoal.lastCall.args[0], null);
});

test('follow-player reports a player it cannot see', async (t) => {
  const bot = makeBot({ players: { Steve: {} } });

  const { text } = await toolRunner(registerPositionTools, bot)('follow-player', { username: 'Steve' });

  t.regex(text, /can't see Steve/i);
  t.false(bot.pathfinder.setGoal.called);
});

// use-block

test('use-block activates a block and reports its new state', async (t) => {
  let open = false;
  const door = () => ({ name: 'oak_door', position: new Vec3(2, 64, 0), getProperties: () => ({ open, half: 'lower' }) });
  const bot = makeBot({ blockAt: door, isABed: () => false, activateBlock: sinon.stub().callsFake(async () => { open = true; }) });

  const { text } = await toolRunner(registerBlockTools, bot)('use-block', { x: 2, y: 64, z: 0 });

  t.true(bot.activateBlock.calledOnce);
  t.regex(text, /Used oak_door.*open: true/);
});

test('use-block refuses air and beds', async (t) => {
  for (const name of ['air', 'red_bed']) {
    const bot = makeBot({ blockAt: () => ({ name }), isABed: () => name === 'red_bed', activateBlock: sinon.stub() });

    await toolRunner(registerBlockTools, bot)('use-block', { x: 2, y: 64, z: 0 });

    t.false(bot.activateBlock.called);
  }
});

// sleep

function makeSleeper(extra: object = {}) {
  return makeBot({
    game: { dimension: 'overworld' },
    isABed: () => true,
    findBlock: sinon.stub().returns({ name: 'red_bed', position: new Vec3(2, 64, 0) }),
    isSleeping: false,
    sleep: sinon.stub().resolves(),
    wake: sinon.stub().resolves(),
    ...extra
  });
}

test.serial('sleep uses the nearest bed and waits to wake up', async (t) => {
  const clock = sinon.useFakeTimers();
  const bot = makeSleeper();
  bot.sleep.callsFake(async () => { bot.isSleeping = true; });

  const pending = toolRunner(registerBlockTools, bot)('sleep');
  await clock.tickAsync(3000);
  bot.isSleeping = false;
  await clock.tickAsync(1000);

  t.regex((await pending).text, /Slept/);
  t.false(bot.wake.called);
});

test.serial('sleep gets up when the night is not skipped', async (t) => {
  const clock = sinon.useFakeTimers();
  const bot = makeSleeper();
  bot.sleep.callsFake(async () => { bot.isSleeping = true; });

  const pending = toolRunner(registerBlockTools, bot)('sleep');
  await clock.tickAsync(20000);

  t.regex((await pending).text, /night was not skipped/);
  t.true(bot.wake.calledOnce);
});

test('sleep refuses outside the overworld, where beds explode', async (t) => {
  const bot = makeSleeper({ game: { dimension: 'the_nether' } });

  const { isError, text } = await toolRunner(registerBlockTools, bot)('sleep');

  t.true(isError);
  t.regex(text, /explode/);
  t.false(bot.sleep.called);
});

test('sleep reports when there is no bed', async (t) => {
  const bot = makeSleeper({ findBlock: () => null });

  t.regex((await toolRunner(registerBlockTools, bot)('sleep')).text, /No bed found/);
});

// trade

function makeTrader(trades: object[]) {
  const villager = { trades, close: sinon.stub() };
  const bot = makeBot({
    nearestEntity: nearest([makeEntity('villager', 2)]),
    openVillager: sinon.stub().resolves(villager),
    trade: sinon.stub().resolves()
  });
  return { bot, villager, run: toolRunner(registerTradeTools, bot) };
}

const wheatTrade = {
  inputItem1: { name: 'wheat', count: 20 }, realPrice: 18, hasItem2: false, inputItem2: null,
  outputItem: { name: 'emerald', count: 1 }, tradeDisabled: false, nbTradeUses: 4, maximumNbTradeUses: 16
};

test('trade lists numbered offers with the real price', async (t) => {
  const { bot, villager, run } = makeTrader([wheatTrade]);

  const { text } = await run('trade');

  t.regex(text, /1\. 18 wheat -> 1 emerald \(12 left\)/);
  t.false(bot.trade.called);
  t.true(villager.close.calledOnce);
});

test('trade executes the numbered offer once by default', async (t) => {
  const { bot, villager, run } = makeTrader([wheatTrade]);

  await run('trade', { tradeNumber: 1 });

  t.deepEqual(bot.trade.firstCall.args, [villager, 0, 1]);
  t.true(villager.close.calledOnce);
});

test('trade rejects unknown and sold-out offers', async (t) => {
  const { bot, villager, run } = makeTrader([{ ...wheatTrade, nbTradeUses: 16 }]);

  t.true((await run('trade', { tradeNumber: 2 })).isError);
  t.true((await run('trade', { tradeNumber: 1 })).isError);
  t.false(bot.trade.called);
  t.is(villager.close.callCount, 2);
});

// fish

function makeFisher(extra: object = {}) {
  return makeBot({
    version: '26.1',
    inventory: { items: () => [{ name: 'fishing_rod' }] },
    findBlocks: () => [new Vec3(5, 63, 0)],
    blockAt: () => ({ name: 'air' }),
    equip: sinon.stub().resolves(),
    fish: sinon.stub().resolves(),
    activateItem: sinon.stub(),
    ...extra
  });
}

test.serial('fish casts at open water and reports the catch', async (t) => {
  const clock = sinon.useFakeTimers();
  const bot = makeFisher();
  bot.fish.callsFake(async () => {
    setTimeout(() => bot.emit('playerCollect', bot.entity, { getDroppedItem: () => ({ name: 'cod', count: 1 }) }), 500);
  });

  const pending = toolRunner(registerFishingTools, bot)('fish');
  await clock.tickAsync(5000);

  t.regex((await pending).text, /Caught 1 cod/);
  t.true(bot.lookAt.calledBefore(bot.fish));
  t.is(bot.listenerCount('playerCollect'), 0);
});

test.serial('fish reels in when nothing bites', async (t) => {
  const clock = sinon.useFakeTimers();
  const bot = makeFisher();
  bot.fish.returns(new Promise(() => {}));

  const pending = toolRunner(registerFishingTools, bot)('fish', { timeoutMs: 1000 });
  await clock.tickAsync(2000);

  t.regex((await pending).text, /Nothing bit/);
  t.true(bot.activateItem.calledOnce);
});

test('fish needs a rod and open water', async (t) => {
  const noRod = makeFisher({ inventory: { items: () => [] } });
  t.regex((await toolRunner(registerFishingTools, noRod)('fish')).text, /No fishing rod/);

  const covered = makeFisher({ blockAt: () => ({ name: 'stone' }) });
  t.regex((await toolRunner(registerFishingTools, covered)('fish')).text, /No open water/);
  t.false(covered.fish.called);
});
