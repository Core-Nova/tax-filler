/**
 * When a request that failed is sent again, and after how long. Pure functions: the request layer
 * (client.ts) applies them, tests call them directly.
 *
 * A request may be repeated only when repeating cannot do harm: it reads or replaces (GET, HEAD,
 * PUT, DELETE), or it carries an `Idempotency-Key` the server uses to recognise the repeat. A 4xx
 * answer is final, except 408 and 429; 429 is waited out according to `Retry-After`.
 */

export const RETRY_LIMITS = {
  /** Repeats after the first try. */
  maxRetries: 2,
  baseDelayMs: 400,
  maxDelayMs: 8000,
  /** A server asking for a longer wait than this is not waited for in one request. */
  maxRetryAfterMs: 10000,
} as const;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'PUT', 'DELETE']);
const TRANSIENT_STATUSES = new Set([0, 408, 429, 502, 503, 504]);

/** True for a method that may be repeated without a key. */
export function isIdempotentMethod(method: string): boolean {
  return SAFE_METHODS.has(method.toUpperCase());
}

/** Whether a failed attempt (status 0 = no connection) may be tried again; `attempt` counts from 1. */
export function shouldRetry(input: {
  method: string;
  hasIdempotencyKey: boolean;
  status: number;
  attempt: number;
  maxRetries?: number;
  retryAfterMs?: number;
}): boolean {
  const max = input.maxRetries ?? RETRY_LIMITS.maxRetries;
  if (input.attempt > max) return false;
  if (!TRANSIENT_STATUSES.has(input.status)) return false;
  if (!isIdempotentMethod(input.method) && !input.hasIdempotencyKey) return false;
  // 429 without a usable Retry-After is not retried: the server did not say when
  if (input.status === 429) {
    return input.retryAfterMs !== undefined && input.retryAfterMs <= RETRY_LIMITS.maxRetryAfterMs;
  }
  return true;
}

/** `Retry-After` as milliseconds: delta-seconds or an HTTP date; undefined when absent or unreadable. */
export function parseRetryAfter(
  value: string | null,
  now: number = Date.now(),
): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/** Exponential backoff with full jitter; a server's `Retry-After` is the minimum. `random` is in [0, 1). */
export function backoffDelay(
  attempt: number,
  random: () => number = Math.random,
  retryAfterMs?: number,
): number {
  const ceiling = Math.min(RETRY_LIMITS.maxDelayMs, RETRY_LIMITS.baseDelayMs * 2 ** (attempt - 1));
  const jittered = Math.floor(random() * ceiling);
  return Math.max(jittered, retryAfterMs ?? 0);
}

/** A fresh key for one logical create; the same key is sent again on every repeat of that create. */
export function newIdempotencyKey(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A save call that takes longer than this counts as a timeout and is queued. */
export const SAVE_TIMEOUT_MS = 15000;
