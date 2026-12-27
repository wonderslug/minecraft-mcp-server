import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

export interface ServerConfig {
  host: string;
  port: number;
  username: string;
  auth: 'offline' | 'microsoft';
  promptUsers: string[];
}

export function parseConfig(): ServerConfig {
  return yargs(hideBin(process.argv))
    .option('host', {
      type: 'string',
      description: 'Minecraft server host',
      default: 'localhost'
    })
    .option('port', {
      type: 'number',
      description: 'Minecraft server port',
      default: 25565
    })
    .option('username', {
      type: 'string',
      description: 'Bot username',
      default: 'LLMBot'
    })
    .option('auth', {
      choices: ['offline', 'microsoft'] as const,
      description: 'Authentication mode (microsoft is required for online-mode servers)',
      default: 'offline' as const
    })
    .option('prompt-users', {
      type: 'string',
      description: 'Comma-separated players who may give the bot instructions in-game (off when empty)',
      default: '',
      coerce: (value: string) => String(value).split(',').map(name => name.trim()).filter(Boolean)
    })
    .help()
    .alias('help', 'h')
    .parseSync();
}
