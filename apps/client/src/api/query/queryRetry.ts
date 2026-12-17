/**
 * When the query client repeats a failed read. Only what can pass by itself: no connection, a timeout (408), the server
 * asking to wait (429, if it says for how long and not for too long) and a 5xx, at most twice. Every other answer
 * (401, 403, 404, 409, 422, ...) is final: asking again gives the same answer. Pure functions, tested directly.
 */
import { RETRY_LIMITS, backoffDelay } from '../retryPolicy';
import { toApiError } from './apiError';

export const QUERY_MAX_RETRIES = 2;

/** True when a read that failed `failureCount` times (0 = the first try failed) is tried once more. */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= QUERY_MAX_RETRIES) return false;
  const { status, retryAfterMs } = toApiError(error);
  if (status === 0 || status === 408) return true;
  if (status === 429)
    return retryAfterMs === undefined || retryAfterMs <= RETRY_LIMITS.maxRetryAfterMs;
  return status >= 500;
}

/** Exponential back-off with jitter; the server's `Retry-After` is the minimum. */
export function queryRetryDelay(
  failureCount: number,
  error: unknown,
  random: () => number = Math.random,
): number {
  return backoffDelay(failureCount + 1, random, toApiError(error).retryAfterMs);
}
