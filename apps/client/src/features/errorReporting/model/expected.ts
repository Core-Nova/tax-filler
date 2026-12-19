import { ApiError } from '../../../api/client';

const OFFLINE =
  /network request failed|failed to fetch|load failed|networkerror|aborted|timed out/i;

/**
 * Expected errors are shown to the person or are a fact of life on a phone, so they are never reported: a problem
 * answer of the API (`ApiError`, also the offline `network` one), a failed or aborted request, an abort.
 */
export function isExpectedError(error: unknown): boolean {
  if (error instanceof ApiError) return true;
  if (!(error instanceof Error)) return false;
  if (error.name === 'AbortError') return true;
  return error.name === 'TypeError' && OFFLINE.test(error.message);
}
