import type mineflayer from 'mineflayer';

const MAX_WAITING_PROMPTS = 100;

export interface Prompt {
  from: string;
  via: 'whisper' | 'chat';
  text: string;
  timestamp: number;
}

// The parts used here of minecraft-protocol's 'playerChat' event (Minecraft 1.19.1 and newer).
export interface PlayerChatData {
  plainMessage?: string;
  sender?: string;
  type: number | { chatType?: number };
}

// Returns the order in a chat message, or null if it is not one from an allowed player.
// The sender is looked up by the account ID the server attaches, because message text can be faked.
export function readPrompt(bot: mineflayer.Bot, data: PlayerChatData, allowedUsers: string[]): Prompt | null {
  if (!data.sender || !data.plainMessage) return null;

  const from = Object.values(bot.players).find(player => player.uuid === data.sender)?.username;
  if (!from || !allowedUsers.includes(from)) return null;

  const typeId = typeof data.type === 'object' ? data.type.chatType : data.type;
  const formats = (bot.registry as unknown as { chatFormattingById?: Record<number, { name: string }> }).chatFormattingById;
  const typeName = typeId === undefined ? '' : formats?.[typeId]?.name ?? '';
  const message = data.plainMessage.trim();

  if (typeName.endsWith('msg_command_incoming')) {
    return { from, via: 'whisper', text: message, timestamp: Date.now() };
  }
  if (typeName.endsWith('msg_command_outgoing')) return null;

  // Public chat only counts when it starts with the bot's name.
  const [, name, text] = /^@?(\w+)[\s,:]+(.+)$/s.exec(message) ?? [];
  if (name?.toLowerCase() !== bot.username.toLowerCase()) return null;
  return { from, via: 'chat', text, timestamp: Date.now() };
}

// Keeps prompts until they are asked for, so none are missed while the agent is busy.
export class PromptQueue {
  private prompts: Prompt[] = [];
  private wake: (() => void) | null = null;

  add(prompt: Prompt): void {
    this.prompts.push(prompt);
    if (this.prompts.length > MAX_WAITING_PROMPTS) {
      this.prompts.shift();
    }
    this.wake?.();
  }

  keepOnlyFrom(users: string[]): void {
    this.prompts = this.prompts.filter(prompt => users.includes(prompt.from));
  }

  // Returns all waiting prompts, or an empty list after timeoutMs. A cancelled wait takes nothing.
  async waitForPrompts(timeoutMs: number, signal?: AbortSignal): Promise<Prompt[]> {
    if (this.prompts.length === 0 && !signal?.aborted) {
      await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', done);
          if (this.wake === done) this.wake = null;
          resolve();
        };
        const timer = setTimeout(done, timeoutMs);
        signal?.addEventListener('abort', done);
        this.wake?.();
        this.wake = done;
      });
    }
    return signal?.aborted ? [] : this.prompts.splice(0);
  }
}

// "follow Foo's commands" / "stop following Foo's commands". The apostrophe is optional.
const ACCESS_COMMAND = /^(follow|stop following) (\w+)(['’]s?)? commands[.!]?$/i;

// Who may instruct the bot: the primary users from --prompt-users, plus players they add in-game.
// Handled here and not by an agent tool, so an added player cannot talk the agent into adding more.
export class PromptAccess {
  private addedUsers: string[] = [];

  constructor(private readonly primaryUsers: string[]) {}

  allowedUsers(): string[] {
    return [...this.primaryUsers, ...this.addedUsers];
  }

  // Returns the reply to whisper back, or null if the prompt is not an access command.
  handleCommand(bot: mineflayer.Bot, prompt: Prompt): string | null {
    const [, action, name, possessive] = ACCESS_COMMAND.exec(prompt.text) ?? [];
    if (!action) return null;
    if (!this.primaryUsers.includes(prompt.from)) {
      return 'Only a primary user can change whose commands I follow.';
    }

    const adding = action.toLowerCase() === 'follow';
    const known = adding
      ? Object.keys(bot.players).filter(player => player !== bot.username)
      : this.allowedUsers();

    // Without an apostrophe "Foos" may mean Foo or Foos.
    const wanted = [name.toLowerCase()];
    if (!possessive && /.s$/i.test(name)) wanted.push(name.slice(0, -1).toLowerCase());
    const matches = known.filter(player => wanted.includes(player.toLowerCase()));

    if (matches.length > 1) {
      return `That could mean ${matches.join(', ')}. Use an apostrophe, like: ${action} ${matches[0]}'s commands`;
    }
    const [player] = matches;
    if (!player) {
      return adding ? `I can't see ${name} online, so I didn't add them.` : `I wasn't following ${name}'s commands.`;
    }

    if (this.primaryUsers.includes(player)) {
      return adding
        ? `I already follow ${player}'s commands.`
        : `${player} is a primary user, set by --prompt-users, so I can't remove them in-game.`;
    }
    if (!adding) {
      this.addedUsers = this.addedUsers.filter(user => user !== player);
      return `I'll stop following ${player}'s commands.`;
    }
    if (!this.addedUsers.includes(player)) this.addedUsers.push(player);
    return `I'll follow ${player}'s commands until I'm restarted.`;
  }
}

export function handlePlayerChat(bot: mineflayer.Bot, data: PlayerChatData, access: PromptAccess, queue: PromptQueue): void {
  const prompt = readPrompt(bot, data, access.allowedUsers());
  if (!prompt) return;

  const reply = access.handleCommand(bot, prompt);
  if (reply === null) {
    queue.add(prompt);
    return;
  }
  queue.keepOnlyFrom(access.allowedUsers());
  bot.whisper(prompt.from, reply);
}
