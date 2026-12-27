import test from 'ava';
import sinon from 'sinon';
import { EventEmitter } from 'node:events';
import mineflayer from 'mineflayer';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BotConnection } from '../src/bot-connection.js';
import { ToolFactory } from '../src/tool-factory.js';
import { registerConnectionTools } from '../src/tools/connection-tools.js';

const RECONNECT_DELAY = 10;
const pause = () => new Promise(resolve => setTimeout(resolve, RECONNECT_DELAY * 5));

type FakeBot = EventEmitter & { end: sinon.SinonStub; _client: EventEmitter & { socket?: object } };

// Runs the tools on a real BotConnection. No test contacts Microsoft or a Minecraft server.
function setup(auth: 'offline' | 'microsoft', socketOpen: boolean) {
  const bots: FakeBot[] = [];
  const createBot = sinon.stub(mineflayer, 'createBot').callsFake(() => {
    const client = Object.assign(new EventEmitter(), socketOpen ? { socket: {} } : {});
    const bot = Object.assign(new EventEmitter(), { end: sinon.stub(), quit: sinon.stub(), _client: client });
    bots.push(bot);
    return bot as unknown as mineflayer.Bot;
  });
  const connection = new BotConnection(
    { host: 'localhost', port: 25565, username: 'TestBot', auth },
    { onLog: sinon.stub(), onChatMessage: sinon.stub() },
    RECONNECT_DELAY
  );
  connection.connect();

  const server = { tool: sinon.stub() };
  const factory = new ToolFactory(server as unknown as McpServer, connection);
  registerConnectionTools(factory, connection);
  factory.registerTool('other-tool', 'Any other tool', {}, async () => factory.createResponse('ran'));

  const run = async (name: string) => {
    const result = await server.tool.getCalls().find(c => c.args[0] === name)!.args[3]({});
    return { text: result.content[0].text as string, isError: Boolean(result.isError) };
  };
  const setState = (state: string) => { (connection as unknown as { state: string }).state = state; };
  // What the library does when it needs the user to sign in.
  const issueCode = (user_code: string, expires_in = 900) => createBot.lastCall.args[0].onMsaCode!({
    user_code, expires_in, verification_uri: 'https://www.microsoft.com/link',
    device_code: 'secret-device-code', interval: 5, message: 'unused'
  });
  return { connection, bots, run, setState, issueCode };
}

test.afterEach.always(() => {
  sinon.restore();
});

test.serial('disconnect leaves the server and other tools do not rejoin', async (t) => {
  const { connection, bots, run, setState } = setup('offline', true);
  setState('connected');

  const result = await run('disconnect');
  bots[0].emit('end', 'disconnect.quitting');
  const other = await run('other-tool');
  await pause();

  t.false(result.isError);
  t.true(bots[0].end.calledOnce);
  t.is(connection.getState(), 'disconnected');
  t.true(other.isError);
  t.regex(other.text, /connect tool/);
  t.is(bots.length, 1);
});

test.serial('disconnect while already offline does not join first', async (t) => {
  const { bots, run } = setup('offline', true);
  bots[0].emit('end', 'socketClosed');

  const result = await run('disconnect');
  await pause();

  t.false(result.isError);
  t.is(bots.length, 1);
});

test.serial('disconnect cancels a scheduled reconnect', async (t) => {
  const { connection, bots, run } = setup('offline', true);
  bots[0].emit('end', 'socketClosed');
  connection.attemptReconnect();

  await run('disconnect');
  await pause();

  t.is(bots.length, 1);
  t.is(connection.getState(), 'disconnected');
});

test.serial('disconnect during sign-in closes the connection as soon as it opens', async (t) => {
  const { connection, bots, run } = setup('microsoft', false);

  await run('disconnect');
  t.true(bots[0].end.notCalled);

  bots[0]._client.emit('connect');
  t.true(bots[0].end.calledOnce);
  t.is(connection.getState(), 'disconnected');
});

test.serial('connect rejoins after disconnect and other tools work again', async (t) => {
  const { bots, run, setState } = setup('offline', true);
  setState('connected');
  await run('disconnect');
  bots[0].emit('end', 'disconnect.quitting');

  const connecting = run('connect');
  await pause();
  t.is(bots.length, 2);
  setState('connected');

  t.false((await connecting).isError);
  t.is((await run('other-tool')).text, 'ran');
});

test.serial('connect during a pending sign-in resumes it instead of starting another', async (t) => {
  const { bots, run } = setup('microsoft', false);
  await run('disconnect');

  const result = await run('connect');
  bots[0]._client.emit('connect');
  await pause();

  t.regex(result.text, /connecting/);
  t.is(bots.length, 1);
  t.true(bots[0].end.notCalled);
});

for (const tool of ['connect', 'other-tool']) {
  test.serial(`${tool} returns the sign-in link and code while sign-in is pending`, async (t) => {
    const { run, issueCode } = setup('microsoft', false);
    issueCode('ABCD1234');

    const { text } = await run(tool);

    t.regex(text, /^ACTION REQUIRED/);
    t.true(text.includes('https://www.microsoft.com/link?otc=ABCD1234'));
    t.regex(text, /Code: ABCD1234/);
    t.regex(text, /connect tool/);
    t.false(text.includes('secret-device-code'));
  });
}

test.serial('connect does not report a pending sign-in as a failure', async (t) => {
  const { run, issueCode } = setup('microsoft', false);
  issueCode('ABCD1234');
  t.false((await run('connect')).isError);
  t.true((await run('other-tool')).isError);
});

test.serial('a call made just before the code arrives waits for it', async (t) => {
  const { run, issueCode } = setup('microsoft', false);
  const result = run('connect');
  setTimeout(() => issueCode('ABCD1234'), 5);
  t.regex((await result).text, /ABCD1234/);
});

test.serial('a call that restarts a failed sign-in returns the new code', async (t) => {
  const { bots, run, issueCode } = setup('microsoft', false);
  issueCode('OLD11111');
  bots[0].emit('error', new Error('Authentication failed, timed out'));

  const result = run('connect');
  await pause();
  t.is(bots.length, 2);
  issueCode('NEW22222');

  const { text } = await result;
  t.true(text.includes('NEW22222'));
  t.false(text.includes('OLD11111'));
});

test.serial('the code is no longer returned once signed in', async (t) => {
  const { bots, run, issueCode } = setup('microsoft', false);
  issueCode('ABCD1234');
  bots[0]._client.emit('session', {});
  const { text } = await run('connect');
  t.false(text.includes('ABCD1234'));
  t.regex(text, /connecting/);
});

test.serial('an expired code is not returned', async (t) => {
  const { run, issueCode } = setup('microsoft', false);
  issueCode('ABCD1234', 0);
  t.false((await run('connect')).text.includes('ABCD1234'));
});
