import test from 'ava';
import { spawnSync } from 'node:child_process';
import { parseConfig } from '../src/config.js';

test('parseConfig returns default values', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js'];
  
  const config = parseConfig();
  
  t.is(config.host, 'localhost');
  t.is(config.port, 25565);
  t.is(config.username, 'LLMBot');
  
  process.argv = originalArgv;
});

test('parseConfig parses custom host', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js', '--host', 'example.com'];
  
  const config = parseConfig();
  
  t.is(config.host, 'example.com');
  t.is(config.port, 25565);
  t.is(config.username, 'LLMBot');
  
  process.argv = originalArgv;
});

test('parseConfig parses custom port', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js', '--port', '12345'];
  
  const config = parseConfig();
  
  t.is(config.host, 'localhost');
  t.is(config.port, 12345);
  t.is(config.username, 'LLMBot');
  
  process.argv = originalArgv;
});

test('parseConfig parses custom username', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js', '--username', 'CustomBot'];
  
  const config = parseConfig();
  
  t.is(config.host, 'localhost');
  t.is(config.port, 25565);
  t.is(config.username, 'CustomBot');
  
  process.argv = originalArgv;
});

test('parseConfig parses all custom options', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js', '--host', 'server.net', '--port', '9999', '--username', 'TestBot'];
  
  const config = parseConfig();
  
  t.is(config.host, 'server.net');
  t.is(config.port, 9999);
  t.is(config.username, 'TestBot');
  
  process.argv = originalArgv;
});

test('parseConfig handles numeric port as number type', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js', '--port', '30000'];
  
  const config = parseConfig();
  
  t.is(typeof config.port, 'number');
  t.is(config.port, 30000);
  
  process.argv = originalArgv;
});

test('parseConfig defaults auth to offline', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js'];

  const config = parseConfig();

  t.is(config.auth, 'offline');

  process.argv = originalArgv;
});

test('parseConfig parses microsoft auth', (t) => {
  const originalArgv = process.argv;
  process.argv = ['node', 'script.js', '--auth', 'microsoft'];

  const config = parseConfig();

  t.is(config.auth, 'microsoft');

  process.argv = originalArgv;
});

test('--help output lists the auth option', (t) => {
  const result = spawnSync(process.execPath, ['--import=tsx', 'src/main.ts', '--help'], { encoding: 'utf8' });

  t.is(result.status, 0);
  t.regex(result.stdout, /--auth .*"offline", "microsoft"/s);
});

test('unknown auth value is rejected with a visible error', (t) => {
  const result = spawnSync(process.execPath, ['--import=tsx', 'src/main.ts', '--auth', 'mojang'], { encoding: 'utf8', timeout: 30000 });

  t.is(result.status, 1);
  t.regex(result.stderr, /Invalid values/);
  t.is(result.stdout, '');
});

const promptUserCases: [string[], string[]][] = [
  [[], []],
  [['--prompt-users', 'Boss'], ['Boss']],
  [['--prompt-users', 'Boss, Friend'], ['Boss', 'Friend']]
];

for (const [args, expected] of promptUserCases) {
  test(`parseConfig reads prompt users: ${args.join(' ') || 'none'}`, (t) => {
    const originalArgv = process.argv;
    process.argv = ['node', 'script.js', ...args];

    t.deepEqual((parseConfig() as unknown as { promptUsers: string[] }).promptUsers, expected);

    process.argv = originalArgv;
  });
}
