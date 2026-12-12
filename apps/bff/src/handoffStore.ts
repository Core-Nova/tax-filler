import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';

/** What a hand-off code stands for: one person and one case. No name, no address, nothing from the return. */
export interface HandoffEntry {
  userId: string;
  caseId: string;
}

/**
 * Hand-off codes by the SHA-256 of the code, so a store dump holds no usable code. A code is taken once:
 * `take` returns the entry and removes it in one step, even when the entry has run out (then it is undefined).
 */
export interface HandoffStore {
  put(code: string, entry: HandoffEntry, ttlSeconds: number): Promise<void>;
  take(code: string): Promise<HandoffEntry | undefined>;
}

const keyOf = (code: string) => createHash('sha256').update(code).digest('hex');

export class MemoryHandoffStore implements HandoffStore {
  private entries = new Map<string, { entry: HandoffEntry; expires: number }>();
  constructor(private now: () => number = Date.now) {}

  async put(code: string, entry: HandoffEntry, ttlSeconds: number) {
    this.entries.set(keyOf(code), { entry: { ...entry }, expires: this.now() + ttlSeconds * 1000 });
  }

  async take(code: string) {
    const key = keyOf(code);
    const found = this.entries.get(key);
    this.entries.delete(key);
    return found && found.expires > this.now() ? found.entry : undefined;
  }
}

export class RedisHandoffStore implements HandoffStore {
  constructor(
    private redis: Redis,
    private prefix = 'bff:handoff:',
  ) {}

  async put(code: string, entry: HandoffEntry, ttlSeconds: number) {
    await this.redis.set(`${this.prefix}${keyOf(code)}`, JSON.stringify(entry), 'EX', ttlSeconds);
  }

  async take(code: string) {
    const raw = await this.redis.getdel(`${this.prefix}${keyOf(code)}`);
    if (!raw) return undefined;
    try {
      const value = JSON.parse(raw) as Partial<HandoffEntry>;
      return typeof value.userId === 'string' && typeof value.caseId === 'string'
        ? { userId: value.userId, caseId: value.caseId }
        : undefined;
    } catch {
      return undefined;
    }
  }
}
