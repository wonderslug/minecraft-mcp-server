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
