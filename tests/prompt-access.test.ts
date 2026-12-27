import test from 'ava';
import sinon from 'sinon';
import type mineflayer from 'mineflayer';
import { handlePlayerChat, PromptAccess, PromptQueue } from '../src/prompts.js';

// Boss is the primary user. Every player's account ID is their name plus "-id".
function setup(online = ['Boss', 'Foo', 'Bar', 'HelperBot']) {
  const whisper = sinon.stub();
  const players: Record<string, object> = {};
  const setOnline = (names: string[]) => {
    for (const name of Object.keys(players)) delete players[name];
    for (const name of names) players[name] = { username: name, uuid: `${name}-id` };
  };
  setOnline(online);
  const bot = {
    username: 'HelperBot',
    players,
    whisper,
    registry: { chatFormattingById: { 0: { name: 'minecraft:chat' }, 2: { name: 'minecraft:msg_command_incoming' } } }
  } as unknown as mineflayer.Bot;
  const access = new PromptAccess(['Boss']);
  const queue = new PromptQueue();

  const say = (from: string, plainMessage: string, chatType = 2) =>
    handlePlayerChat(bot, { plainMessage, sender: `${from}-id`, type: { chatType } }, access, queue);
  const queued = async () => (await queue.waitForPrompts(1)).map(p => `${p.from}: ${p.text}`);
  const lastReply = () => whisper.lastCall?.args as [string, string] | undefined;
  return { say, queued, lastReply, whisper, setOnline };
}

for (const command of ["follow Foo's commands", 'follow Foo’s commands', 'follow Foos commands', 'Follow foo commands.']) {
  test(`a primary user can add a player: ${command}`, async (t) => {
    const { say, queued, lastReply } = setup();

    say('Boss', command);
    say('Foo', 'dig here');

    t.deepEqual(await queued(), ['Foo: dig here']);
    t.is(lastReply()![0], 'Boss');
    t.regex(lastReply()![1], /Foo/);
  });
}

test('adding works from public chat addressed to the bot', async (t) => {
  const { say, queued } = setup();
  say('Boss', "HelperBot follow Foo's commands", 0);
  say('Foo', 'dig here');
  t.deepEqual(await queued(), ['Foo: dig here']);
});

test('an added player cannot add others, and the agent never sees the attempt', async (t) => {
  const { say, queued, lastReply } = setup();
  say('Boss', "follow Foo's commands");
  say('Foo', "follow Bar's commands");
  t.is(lastReply()![0], 'Foo');
  t.regex(lastReply()![1], /primary/);

  say('Bar', 'dig here');
  t.deepEqual(await queued(), []);
});

test('an added player cannot remove others', async (t) => {
  const { say, queued } = setup();
  say('Boss', "follow Foo's commands");
  say('Boss', "follow Bar's commands");
  say('Foo', "stop following Bar's commands");
  say('Bar', 'dig here');
  t.deepEqual(await queued(), ['Bar: dig here']);
});

test('a stranger gets no reply and changes nothing', async (t) => {
  const { say, queued, whisper } = setup();
  say('Foo', "follow Foo's commands");
  say('Foo', 'dig here');
  t.deepEqual(await queued(), []);
  t.true(whisper.notCalled);
});

test('removing a player works while they are offline and drops their unread messages', async (t) => {
  const { say, queued, setOnline } = setup();
  say('Boss', "follow Foo's commands");
  say('Foo', 'dig here');
  say('Boss', 'come here');
  setOnline(['Boss']);
  say('Boss', "stop following Foo's commands");
  setOnline(['Boss', 'Foo']);
  say('Foo', 'dig again');
  t.deepEqual(await queued(), ['Boss: come here']);
});

test('primary users cannot be removed in-game', async (t) => {
  const { say, queued, lastReply } = setup();
  say('Boss', "stop following Boss's commands");
  t.regex(lastReply()![1], /--prompt-users/);
  say('Boss', 'come here');
  t.deepEqual(await queued(), ['Boss: come here']);
});

test('a player who is not online is not added', async (t) => {
  const { say, queued, lastReply, setOnline } = setup(['Boss']);
  say('Boss', "follow Foo's commands");
  t.regex(lastReply()![1], /online/);
  setOnline(['Boss', 'Foo']);
  say('Foo', 'dig here');
  t.deepEqual(await queued(), []);
});

test('an ambiguous name adds nobody, and an apostrophe settles it', async (t) => {
  const { say, queued, lastReply } = setup(['Boss', 'Foo', 'Foos']);
  say('Boss', 'follow Foos commands');
  t.regex(lastReply()![1], /Foo, Foos/);
  say('Foo', 'one');
  say('Foos', 'two');
  t.deepEqual(await queued(), []);

  say('Boss', "follow Foo's commands");
  say('Foo', 'three');
  say('Foos', 'four');
  t.deepEqual(await queued(), ['Foo: three']);
});

test('the bot cannot be told to follow its own commands', (t) => {
  const { say, lastReply } = setup();
  say('Boss', "follow HelperBot's commands");
  t.regex(lastReply()![1], /online/);
});

test('an ordinary follow order still reaches the agent', async (t) => {
  const { say, queued, whisper } = setup();
  say('Boss', 'follow Foo');
  t.deepEqual(await queued(), ['Boss: follow Foo']);
  t.true(whisper.notCalled);
});
