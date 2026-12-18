/**
 * When a failed upload is tried again, and after how long. Pure: the queue applies it, tests call it.
 * Only a failure that can pass by itself is repeated: no connection (status 0), a 5xx answer or 429.
 * Any other 4xx is final (the file or the request is wrong; asking again changes nothing).
 */
import { ApiError } from '../../../api/client';
import { UploadTransferError } from '../../../documents/io';

export const UPLOAD_RETRY = {
  /** Automatic repeats after the first try; after that the row waits for the person's "Try again". */
  maxRetries: 5,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
} as const;

export function isTransientStatus(status: number): boolean {
  return status === 0 || status === 429 || status >= 500;
}

/** True when the failure may pass by itself. */
export function isRetryable(e: unknown): boolean {
  if (e instanceof ApiError) return isTransientStatus(e.status);
  if (e instanceof UploadTransferError) return isTransientStatus(e.status);
  return false;
}

/** Why a failure is repeated: the connection is gone (no answer) or the server is busy (5xx, 429). */
export type RetryReason = 'network' | 'busy';

export function retryReason(e: unknown): RetryReason {
  const status = e instanceof ApiError || e instanceof UploadTransferError ? e.status : 0;
  return status === 0 ? 'network' : 'busy';
}

/**
 * Exponential backoff with jitter: the wait for repeat number `attempt` (from 1) is between half
 * of and the whole of `min(max, base * 2^(attempt-1))`. `random` is in [0, 1).
 */
export function retryDelay(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(UPLOAD_RETRY.maxDelayMs, UPLOAD_RETRY.baseDelayMs * 2 ** (attempt - 1));
  return Math.floor(ceiling / 2 + random() * (ceiling / 2));
}
