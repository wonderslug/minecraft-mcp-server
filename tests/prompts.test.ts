import test from 'ava';
import sinon from 'sinon';
import { EventEmitter } from 'node:events';
import mineflayer from 'mineflayer';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BotConnection } from '../src/bot-connection.js';
import { ToolFactory } from '../src/tool-factory.js';
import { PromptQueue, readPrompt, type Prompt } from '../src/prompts.js';
import { registerPromptTools } from '../src/tools/prompt-tools.js';

const CHAT = { chatType: 1 };
const WHISPER = { chatType: 3 };
const WHISPER_SENT = { chatType: 4 };
const ALLOWED = ['Boss'];

const bot = {
  username: 'HelperBot',
  players: {
    Boss: { username: 'Boss', uuid: 'boss-id' },
    Stranger: { username: 'Stranger', uuid: 'stranger-id' }
  },
  registry: {
    chatFormattingById: {
      1: { name: 'minecraft:chat' },
      3: { name: 'minecraft:msg_command_incoming' },
      4: { name: 'minecraft:msg_command_outgoing' }
    }
  }
} as unknown as mineflayer.Bot;

function read(plainMessage: string, type: object = CHAT, sender: string | undefined = 'boss-id') {
  const prompt = readPrompt(bot, { plainMessage, type, sender }, ALLOWED);
  return prompt && { from: prompt.from, via: prompt.via, text: prompt.text };
}

const prompt = (text: string): Prompt => ({ from: 'Boss', via: 'whisper', text, timestamp: 0 });

test('a whisper from an allowed player is a prompt', (t) => {
  t.deepEqual(read('follow me', WHISPER), { from: 'Boss', via: 'whisper', text: 'follow me' });
});

for (const message of ['HelperBot follow me', 'helperbot, follow me', '@HelperBot: follow me']) {
  test(`public chat addressed to the bot is a prompt: ${message}`, (t) => {
    t.deepEqual(read(message), { from: 'Boss', via: 'chat', text: 'follow me' });
  });
}

for (const message of ['hello everyone', 'HelperBot2 follow me', 'ask HelperBot to dig', 'HelperBot']) {
  test(`public chat not giving the bot an order is ignored: ${message}`, (t) => {
    t.is(read(message), null);
  });
}

test('players outside the allowlist are ignored, even when naming an allowed player', (t) => {
  t.is(read('follow me', WHISPER, 'stranger-id'), null);
  t.is(read('Boss whispers to you: follow me', WHISPER, 'stranger-id'), null);
  t.is(read('HelperBot follow me', CHAT, 'stranger-id'), null);
});

test('messages without a known sender ID are ignored', (t) => {
  t.is(read('follow me', WHISPER, 'unknown-id'), null);
  t.is(readPrompt(bot, { plainMessage: 'follow me', type: WHISPER }, ALLOWED), null);
});

test('the echo of a sent whisper is not a prompt', (t) => {
  t.is(read('follow me', WHISPER_SENT), null);
});

test('messages sent between waits are returned together, oldest first, once', async (t) => {
  const queue = new PromptQueue();
  queue.add(prompt('dig here'));
  queue.add(prompt('stop'));

  t.deepEqual((await queue.waitForPrompts(5)).map(p => p.text), ['dig here', 'stop']);
  t.deepEqual(await queue.waitForPrompts(5), []);
});

test('a message sent during a wait ends it immediately', async (t) => {
  const queue = new PromptQueue();
  const started = Date.now();
  const waiting = queue.waitForPrompts(5000);
  queue.add(prompt('hi'));

  t.is((await waiting)[0]?.text, 'hi');
  t.true(Date.now() - started < 1000);
});

test('a message after a cancelled wait is kept for the next one', async (t) => {
  const queue = new PromptQueue();
  const controller = new AbortController();
  const waiting = queue.waitForPrompts(5000, controller.signal);
  controller.abort();
  queue.add(prompt('hi'));

  t.deepEqual(await waiting, []);
  t.deepEqual((await queue.waitForPrompts(5)).map(p => p.text), ['hi']);
});

function runWaitTool(queue: PromptQueue, signal = new AbortController().signal) {
  const server = { tool: sinon.stub() };
  const connection = { checkConnectionAndReconnect: sinon.stub().resolves({ connected: true }) };
  registerPromptTools(new ToolFactory(server as unknown as McpServer, connection as unknown as BotConnection), queue, 20);
  return server.tool.firstCall.args[3]({}, { signal });
}

test('wait-for-prompt reports who asked, how, and what', async (t) => {
  const queue = new PromptQueue();
  queue.add(prompt('follow me'));

  const text = (await runWaitTool(queue)).content[0].text;
  t.regex(text, /Boss/);
  t.regex(text, /whisper/);
  t.regex(text, /follow me/);
});

test('wait-for-prompt says so when nobody asked anything', async (t) => {
  const result = await runWaitTool(new PromptQueue());
  t.falsy(result.isError);
  t.regex(result.content[0].text, /No messages yet/);
});

test('cancelling wait-for-prompt does not lose the next message', async (t) => {
  const queue = new PromptQueue();
  const controller = new AbortController();
  const waiting = runWaitTool(queue, controller.signal);
  await new Promise(resolve => setTimeout(resolve, 2));
  controller.abort();
  queue.add(prompt('hi'));
  await waiting;

  t.is((await queue.waitForPrompts(5)).length, 1);
});

test.serial('the connection passes on player chat with its sender data', (t) => {
  const client = new EventEmitter();
  const fakeBot = Object.assign(new EventEmitter(), { _client: client });
  sinon.stub(mineflayer, 'createBot').returns(fakeBot as unknown as mineflayer.Bot);
  const onPlayerChat = sinon.stub();
  new BotConnection(
    { host: 'localhost', port: 25565, username: 'TestBot' },
    { onLog: sinon.stub(), onChatMessage: sinon.stub(), onPlayerChat } as ConstructorParameters<typeof BotConnection>[1]
  ).connect();

  const data = { plainMessage: 'hi', sender: 'boss-id', type: WHISPER };
  client.emit('playerChat', data);

  t.true(onPlayerChat.calledOnceWith(fakeBot, data));
  sinon.restore();
});
