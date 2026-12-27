import test from 'ava';
import sinon from 'sinon';
import { EventEmitter } from 'node:events';
import mineflayer from 'mineflayer';
import { BotConnection } from '../src/bot-connection.js';

test('constructor initializes with correct state', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  t.is(connection.getState(), 'disconnected');
  t.deepEqual(connection.getConfig(), config);
  t.is(connection.getBot(), null);
  t.false(connection.isConnected());
});

test('constructor accepts custom reconnect delay', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const customDelay = 5000;
  const connection = new BotConnection(config, callbacks, customDelay);

  t.is(connection.getState(), 'disconnected');
});

test('getState returns current state', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  t.is(connection.getState(), 'disconnected');
});

test('getConfig returns configuration', (t) => {
  const config = { host: 'example.com', port: 30000, username: 'MyBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  const returnedConfig = connection.getConfig();
  t.is(returnedConfig.host, 'example.com');
  t.is(returnedConfig.port, 30000);
  t.is(returnedConfig.username, 'MyBot');
});

test('getBot returns null initially', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  t.is(connection.getBot(), null);
});

test('isConnected returns false when state is disconnected', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  t.false(connection.isConnected());
});

test('formatError handles Error objects', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  const error = new Error('Test error');
  const formatted = (connection as unknown as { formatError: (error: unknown) => string }).formatError(error);

  t.is(formatted, 'Test error');
});

test('formatError handles plain objects', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  const errorObj = { code: 'ECONNREFUSED', message: 'Connection refused' };
  const formatted = (connection as unknown as { formatError: (error: unknown) => string }).formatError(errorObj);

  t.true(formatted.includes('ECONNREFUSED'));
  t.true(formatted.includes('Connection refused'));
});

test('formatError handles strings', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  const formatted = (connection as unknown as { formatError: (error: unknown) => string }).formatError('Simple error');

  t.is(formatted, '"Simple error"');
});

test('formatError handles non-serializable objects', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  const circular: Record<string, unknown> = {};
  circular.self = circular;
  const formatted = (connection as unknown as { formatError: (error: unknown) => string }).formatError(circular);

  t.is(typeof formatted, 'string');
});

test('checkConnectionAndReconnect returns connected when already connected', async (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);
  
  (connection as unknown as { state: string }).state = 'connected';

  const result = await connection.checkConnectionAndReconnect();

  t.true(result.connected);
  t.is(result.message, undefined);
});

test('checkConnectionAndReconnect returns message when connecting', async (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  (connection as unknown as { state: string }).state = 'connecting';

  const result = await connection.checkConnectionAndReconnect();

  t.false(result.connected);
  t.true(result.message!.includes('connecting'));
});

test('checkConnectionAndReconnect includes setup instructions on failure', async (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks, 100);

  (connection as unknown as { state: string }).state = 'disconnected';

  // Stub attemptReconnect to prevent actual connection attempt
  const attemptReconnectStub = sinon.stub(connection as unknown as { attemptReconnect: () => void }, 'attemptReconnect').callsFake(() => {
    (connection as unknown as { state: string }).state = 'connecting';
  });

  const result = await connection.checkConnectionAndReconnect();

  t.true(attemptReconnectStub.calledOnce);
  t.false(result.connected);
  t.true(result.message!.includes('Cannot connect'));
  t.true(result.message!.includes('localhost:25565'));
  t.true(result.message!.includes('github.com'));

  attemptReconnectStub.restore();
});

test('cleanup clears reconnect timer', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  (connection as unknown as { reconnectTimer: ReturnType<typeof setTimeout> }).reconnectTimer = setTimeout(() => {}, 10000);

  t.notThrows(() => {
    connection.cleanup();
  });
});

test('cleanup does not throw when no bot exists', (t) => {
  const config = { host: 'localhost', port: 25565, username: 'TestBot' };
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection(config, callbacks);

  t.notThrows(() => {
    connection.cleanup();
  });
});

// Replaces mineflayer.createBot so no test contacts Microsoft or a Minecraft server.
function connectWithFakeBot(auth?: 'offline' | 'microsoft') {
  const bots: EventEmitter[] = [];
  const createBot = sinon.stub(mineflayer, 'createBot').callsFake(() => {
    const bot = Object.assign(new EventEmitter(), { quit: sinon.stub(), _client: new EventEmitter() });
    bots.push(bot);
    return bot as unknown as mineflayer.Bot;
  });
  const callbacks = { onLog: sinon.stub(), onChatMessage: sinon.stub() };
  const connection = new BotConnection({ host: 'localhost', port: 25565, username: 'TestBot', auth }, callbacks, 10);
  connection.connect();
  return { connection, createBot, bots, callbacks };
}

const msaCode = {
  device_code: 'secret-device-code',
  user_code: 'ABCD1234',
  verification_uri: 'https://www.microsoft.com/link',
  expires_in: 900,
  interval: 5,
  message: 'unused'
};

test.afterEach.always(() => {
  sinon.restore();
});

for (const auth of ['offline', 'microsoft'] as const) {
  test.serial(`connect passes ${auth} auth to createBot`, (t) => {
    const { createBot } = connectWithFakeBot(auth);

    t.is(createBot.firstCall.args[0].auth, auth);
  });
}

test.serial('sign-in URL and user code are logged without the device code', (t) => {
  const { createBot, callbacks } = connectWithFakeBot('microsoft');

  createBot.firstCall.args[0].onMsaCode!(msaCode);

  t.true(callbacks.onLog.calledOnce);
  const message = callbacks.onLog.firstCall.args[1];
  t.true(message.includes('https://www.microsoft.com/link'));
  t.true(message.includes('ABCD1234'));
  t.false(message.includes('secret-device-code'));
});

test.serial('failed sign-in ends disconnected and the next check retries', async (t) => {
  const { connection, createBot, bots } = connectWithFakeBot('microsoft');
  createBot.firstCall.args[0].onMsaCode!(msaCode);

  bots[0].emit('error', new Error('Authentication failed, timed out'));
  t.is(connection.getState(), 'disconnected');

  const check = connection.checkConnectionAndReconnect();
  await new Promise(resolve => setTimeout(resolve, 50));
  t.is(createBot.callCount, 2);

  (connection as unknown as { state: string }).state = 'connected';
  t.true((await check).connected);
});

test.serial('token cache write failure during sign-in ends disconnected', (t) => {
  const { connection, bots } = connectWithFakeBot('microsoft');

  bots[0].emit('error', Object.assign(new Error('permission denied'), { code: 'EACCES', syscall: 'open' }));

  t.is(connection.getState(), 'disconnected');
});

// The library throws these while handling the ping response, whatever the wording.
function versionError(message: string) {
  const error = new Error(message);
  error.stack = `Error: ${message}\n    at node_modules/minecraft-protocol/src/client/autoVersion.js:32:28`;
  return error;
}

const pingErrors = [
  Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
  Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }),
  new Error('ETIMEDOUT'),
  versionError("Unsupported protocol version '779'"),
  versionError("Cannot read properties of undefined (reading 'minecraftVersion')"),
  versionError('No data available for version 26.4')
];

for (const error of pingErrors) {
  test.serial(`no second attempt while sign-in is pending after ping error: ${error.message}`, async (t) => {
    const { connection, createBot, bots } = connectWithFakeBot('microsoft');
    createBot.firstCall.args[0].onMsaCode!(msaCode);

    bots[0].emit('error', error);
    const result = await connection.checkConnectionAndReconnect();
    await new Promise(resolve => setTimeout(resolve, 50));

    t.is(connection.getState(), 'connecting');
    t.false(result.connected);
    t.true(createBot.calledOnce);
  });
}

test.serial('non-fatal error after sign-in completes keeps connecting', (t) => {
  const { connection, bots } = connectWithFakeBot('microsoft');

  (bots[0] as unknown as { _client: EventEmitter })._client.emit('session', {});
  bots[0].emit('error', new Error('Parse error for login.toClient'));

  t.is(connection.getState(), 'connecting');
});

test.serial('connection ending before spawn ends disconnected', (t) => {
  const { connection, bots } = connectWithFakeBot();

  bots[0].emit('end', 'socketClosed');

  t.is(connection.getState(), 'disconnected');
  t.is(connection.getBot(), null);
});

test.serial('old connection ending during a scheduled reconnect does not reset state', (t) => {
  const { connection, bots } = connectWithFakeBot();

  bots[0].emit('kicked', 'bye');
  connection.attemptReconnect();
  bots[0].emit('end', 'socketClosed');
  t.is(connection.getState(), 'connecting');

  connection.cleanup();
});
