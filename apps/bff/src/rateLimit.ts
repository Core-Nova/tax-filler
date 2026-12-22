import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';

export interface RateVerdict {
  allowed: boolean;
  /** Seconds until the window ends; only meaningful when `allowed` is false. */
  retryAfterSeconds: number;
}

/**
 * Counts calls per key in a fixed window. The key never holds the caller's address in clear: the
 * implementations hash it, so a store dump names nobody.
 */
export interface RateLimiter {
  hit(name: string, subject: string, limit: number, windowSeconds: number): Promise<RateVerdict>;
}

const digest = (subject: string) => createHash('sha256').update(subject).digest('hex').slice(0, 32);

function verdict(count: number, limit: number, windowSeconds: number, nowMs: number): RateVerdict {
  const windowMs = windowSeconds * 1000;
  const left = Math.ceil((windowMs - (nowMs % windowMs)) / 1000);
  return { allowed: count <= limit, retryAfterSeconds: Math.max(1, left) };
}

export class MemoryRateLimiter implements RateLimiter {
  /** Count and end of its window (ms) per key; limits with different windows may share one limiter. */
  private counts = new Map<string, { count: number; endsAt: number }>();
  constructor(private now: () => number = Date.now) {}

  async hit(name: string, subject: string, limit: number, windowSeconds: number) {
    const nowMs = this.now();
    const windowMs = windowSeconds * 1000;
    const window = Math.floor(nowMs / windowMs);
    const key = `${name}:${digest(subject)}:${window}`;
    // windows that have ended are useless: drop them so the map stays small
    for (const [k, entry] of this.counts) if (entry.endsAt <= nowMs) this.counts.delete(k);
    const count = (this.counts.get(key)?.count ?? 0) + 1;
    this.counts.set(key, { count, endsAt: (window + 1) * windowMs });
    return verdict(count, limit, windowSeconds, nowMs);
  }
}

/** Fixed window in Redis, the store the sessions already use. */
export class RedisRateLimiter implements RateLimiter {
  constructor(
    private redis: Redis,
    private now: () => number = Date.now,
    private prefix = 'bff:rl:',
  ) {}

  async hit(name: string, subject: string, limit: number, windowSeconds: number) {
    const nowMs = this.now();
    const window = Math.floor(nowMs / (windowSeconds * 1000));
    const key = `${this.prefix}${name}:${digest(subject)}:${window}`;
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, windowSeconds + 1);
    return verdict(count, limit, windowSeconds, nowMs);
  }
}
