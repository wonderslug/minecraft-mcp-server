import mineflayer from 'mineflayer';
import pathfinderPkg from 'mineflayer-pathfinder';
const { pathfinder, Movements } = pathfinderPkg;
import minecraftData from 'minecraft-data';
import type { PlayerChatData } from './prompts.js';

const SUPPORTED_MINECRAFT_VERSION = '26.1';

// minecraft-protocol pings the server while Microsoft sign-in is still running and reports both
// kinds of failure through the same 'error' event. This picks out the ones from the ping: network
// errors, and version errors thrown by the library's autoVersion.js.
function isServerPingError(code: string, err: Error): boolean {
  const networkError = /^(ECONN|EPIPE|ETIMEDOUT|EHOST|ENET|ENOTFOUND|EAI_|Parse error)/;
  return networkError.test(code) || networkError.test(err.message) || /autoVersion\.js/.test(err.stack ?? '');
}

type ConnectionState = 'connected' | 'connecting' | 'disconnected';

interface BotConfig {
  host: string;
  port: number;
  username: string;
  auth?: 'offline' | 'microsoft';
}

interface ConnectionCheck {
  connected: boolean;
  message?: string;
  signInRequired?: boolean;
}

interface SignInCode {
  verification_uri: string;
  user_code: string;
  expires_in: number;
}

interface ConnectionCallbacks {
  onLog: (level: string, message: string) => void;
  onChatMessage: (username: string, message: string) => void;
  onPlayerChat?: (bot: mineflayer.Bot, data: PlayerChatData) => void;
}

export class BotConnection {
  private bot: mineflayer.Bot | null = null;
  private state: ConnectionState = 'disconnected';
  private config: BotConfig;
  private callbacks: ConnectionCallbacks;
  private isReconnecting = false;
  private isSigningIn = false;
  private signInCode: { uri: string; code: string; expiresAt: number } | null = null;
  private stayDisconnected = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly reconnectDelayMs: number;

  constructor(config: BotConfig, callbacks: ConnectionCallbacks, reconnectDelayMs = 2000) {
    this.config = config;
    this.callbacks = callbacks;
    this.reconnectDelayMs = reconnectDelayMs;
  }

  getBot(): mineflayer.Bot | null {
    return this.bot;
  }

  getState(): ConnectionState {
    return this.state;
  }

  getConfig(): BotConfig {
    return this.config;
  }

  isConnected(): boolean {
    return this.state === 'connected';
  }

  connect(): void {
    const botOptions = {
      host: this.config.host,
      port: this.config.port,
      username: this.config.username,
      auth: this.config.auth,
      onMsaCode: (data: SignInCode) => {
        this.signInCode = { uri: data.verification_uri, code: data.user_code, expiresAt: Date.now() + data.expires_in * 1000 };
        this.callbacks.onLog('info', `Microsoft sign-in required: open ${data.verification_uri} and enter code ${data.user_code}`);
      },
      plugins: { pathfinder },
    };

    this.bot = mineflayer.createBot(botOptions);
    this.state = 'connecting';
    this.isReconnecting = false;
    this.isSigningIn = this.config.auth === 'microsoft';
    this.signInCode = null;

    this.registerEventHandlers(this.bot);
  }

  private registerEventHandlers(bot: mineflayer.Bot): void {
    bot._client.on('session', () => {
      this.isSigningIn = false;
      this.signInCode = null;
    });

    bot._client.on('connect', () => {
      // disconnect() was called before there was a socket to close.
      if (this.stayDisconnected) {
        this.state = 'disconnected';
        bot.end('disconnect.quitting');
      }
    });

    bot.once('spawn', async () => {
      this.state = 'connected';
      this.callbacks.onLog('info', 'Bot spawned in world');

      const mcData = minecraftData(bot.version);
      const defaultMove = new Movements(bot, mcData);
      bot.pathfinder.setMovements(defaultMove);

      bot.chat('LLM-powered bot ready to receive instructions!');
      this.callbacks.onLog('info', `Bot connected successfully. Username: ${this.config.username}, Server: ${this.config.host}:${this.config.port}`);
    });

    bot.on('chat', (username, message) => {
      if (username === bot.username) return;
      this.callbacks.onChatMessage(username, message);
    });

    bot._client.on('playerChat', (data: PlayerChatData) => {
      this.callbacks.onPlayerChat?.(bot, data);
    });

    bot.on('kicked', (reason) => {
      this.callbacks.onLog('error', `Bot was kicked from server: ${this.formatError(reason)}`);
      this.state = 'disconnected';
      bot.quit();
    });

    bot.on('error', (err) => {
      const errorCode = (err as { code?: string }).code || 'Unknown error';
      const errorMsg = err instanceof Error ? err.message : String(err);

      this.callbacks.onLog('error', `Bot error [${errorCode}]: ${errorMsg}`);

      if (this.isSigningIn) {
        // No socket is open yet, so a failed sign-in is never followed by an 'end' event.
        // After a ping error the sign-in is still running, so keep blocking a second attempt.
        if (!isServerPingError(errorCode, err)) {
          this.isSigningIn = false;
          this.signInCode = null;
          this.state = 'disconnected';
        }
        return;
      }

      if (errorCode === 'ECONNREFUSED' || errorCode === 'ETIMEDOUT') {
        this.state = 'disconnected';
      }
    });

    bot.on('login', () => {
      this.callbacks.onLog('info', 'Bot logged in successfully');
    });

    bot.on('end', (reason) => {
      this.callbacks.onLog('info', `Bot disconnected: ${this.formatError(reason)}`);

      if (!this.isReconnecting) {
        this.state = 'disconnected';
      }

      if (this.bot === bot) {
        try {
          bot.removeAllListeners();
          this.bot = null;
          this.callbacks.onLog('info', 'Bot instance cleaned up after disconnect');
        } catch (err) {
          this.callbacks.onLog('warn', `Error cleaning up bot on end event: ${this.formatError(err)}`);
        }
      }
    });
  }

  attemptReconnect(): void {
    if (this.isReconnecting || this.state === 'connecting') {
      return;
    }

    this.isReconnecting = true;
    this.state = 'connecting';
    this.callbacks.onLog('info', `Attempting to reconnect to Minecraft server in ${this.reconnectDelayMs}ms...`);

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }

    this.reconnectTimer = setTimeout(() => {
      if (this.bot) {
        try {
          this.bot.removeAllListeners();
          this.bot.quit('Reconnecting...');
          this.callbacks.onLog('info', 'Old bot instance cleaned up');
        } catch (err) {
          this.callbacks.onLog('warn', `Error while cleaning up old bot: ${this.formatError(err)}`);
        }
      }

      this.callbacks.onLog('info', 'Creating new bot instance...');
      this.connect();
    }, this.reconnectDelayMs);
  }

  async checkConnectionAndReconnect(): Promise<ConnectionCheck> {
    if (this.stayDisconnected) {
      return { connected: false, message: 'The bot was disconnected on request. Use the connect tool to rejoin the server.' };
    }

    const currentState = this.state;

    if (currentState === 'disconnected') {
      this.attemptReconnect();

      const maxWaitTime = this.reconnectDelayMs + 5000;
      const pollInterval = 100;
      const startTime = Date.now();

      while (Date.now() - startTime < maxWaitTime) {
        if (this.state === 'connected') {
          return { connected: true };
        }
        const signIn = this.checkSignIn();
        if (signIn) return signIn;
        await new Promise(resolve => setTimeout(resolve, pollInterval));
      }

      const errorMessage =
        `Cannot connect to Minecraft server at ${this.config.host}:${this.config.port}\n\n` +
        `Please ensure:\n` +
        `1. Minecraft server is running on ${this.config.host}:${this.config.port}\n` +
        `2. Server is accessible from this machine\n` +
        `3. Server version is compatible (latest supported: ${SUPPORTED_MINECRAFT_VERSION})\n\n` +
        `For setup instructions, visit: https://github.com/yuniko-software/minecraft-mcp-server`;

      return { connected: false, message: errorMessage };
    }

    if (currentState === 'connecting') {
      // The code takes a moment to arrive, so wait briefly for it.
      const giveUpAt = Date.now() + this.reconnectDelayMs * 2;
      while (this.isSigningIn && !this.checkSignIn() && Date.now() < giveUpAt) {
        await new Promise(resolve => setTimeout(resolve, Math.min(100, this.reconnectDelayMs)));
      }
      const signIn = this.checkSignIn();
      if (signIn) return signIn;

      return { connected: false, message: 'Bot is connecting to the Minecraft server. Please wait a moment and try again.' };
    }

    return { connected: true };
  }

  // Tool results are the only thing an agent sees, so the sign-in link has to be in them.
  private checkSignIn(): ConnectionCheck | null {
    if (!this.signInCode || Date.now() >= this.signInCode.expiresAt) return null;

    const { uri, code, expiresAt } = this.signInCode;
    const minutes = Math.ceil((expiresAt - Date.now()) / 60000);
    return {
      connected: false,
      signInRequired: true,
      message:
        `ACTION REQUIRED: a person must sign in to the bot's Microsoft account before it can join Minecraft.\n\n` +
        `Show the user this link and code exactly as written:\n` +
        `Link: ${uri}?otc=${code}\n` +
        `Code: ${code}\n` +
        `(If the link does not fill in the code, open ${uri} and type it.)\n\n` +
        `The code expires in about ${minutes} minute(s). It works on any device, including a phone.\n` +
        `Do not open the link or sign in yourself. When the user says they have signed in, call the connect tool. ` +
        `If it returns this message again, wait a few seconds and retry; if the code has changed, show the user the new one.`
    };
  }

  // Leaves the server and stays off it until rejoin() is called.
  disconnect(): void {
    this.stayDisconnected = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    if (this.isReconnecting) {
      this.isReconnecting = false;
      this.state = 'disconnected';
    }

    // Before the socket exists (sign-in, DNS lookup) the library cannot be stopped and connects
    // anyway, so the 'connect' handler closes that connection as soon as it opens.
    if (this.state === 'connecting' && !this.bot?._client.socket) {
      return;
    }

    this.state = 'disconnected';
    this.bot?.end('disconnect.quitting');
  }

  async rejoin(): Promise<ConnectionCheck> {
    this.stayDisconnected = false;
    return this.checkConnectionAndReconnect();
  }

  cleanup(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    if (this.bot) {
      try {
        this.bot.quit('Server shutting down');
      } catch (err) {
        this.callbacks.onLog('warn', `Error during cleanup: ${this.formatError(err)}`);
      }
    }
  }

  private formatError(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
}
