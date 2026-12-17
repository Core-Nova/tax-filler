import type { Redis } from 'ioredis';
import type { BreakGlassContext, BreakGlassStore } from '../models/breakGlass.js';

/** In memory: tests and a single local process. */
export class MemoryBreakGlassStore implements BreakGlassStore {
  private readonly entries = new Map<string, { value: BreakGlassContext; expires: number }>();
  constructor(private readonly now: () => number = Date.now) {}

  async get(adminSessionId: string) {
    const entry = this.entries.get(adminSessionId);
    if (!entry || entry.expires <= this.now()) return undefined;
    return structuredClone(entry.value);
  }

  async set(adminSessionId: string, context: BreakGlassContext, ttlSeconds: number) {
    this.entries.set(adminSessionId, {
      value: structuredClone(context),
      expires: this.now() + ttlSeconds * 1000,
    });
  }

  async delete(adminSessionId: string) {
    this.entries.delete(adminSessionId);
  }
}

const PREFIX = 'bffadmin:breakglass:';

/** In Redis, shared by the replicas; the key expires with the token. */
export class RedisBreakGlassStore implements BreakGlassStore {
  constructor(private readonly redis: Redis) {}

  async get(adminSessionId: string) {
    const raw = await this.redis.get(`${PREFIX}${adminSessionId}`);
    return raw ? (JSON.parse(raw) as BreakGlassContext) : undefined;
  }

  async set(adminSessionId: string, context: BreakGlassContext, ttlSeconds: number) {
    await this.redis.set(`${PREFIX}${adminSessionId}`, JSON.stringify(context), 'EX', ttlSeconds);
  }

  async delete(adminSessionId: string) {
    await this.redis.del(`${PREFIX}${adminSessionId}`);
  }
}
