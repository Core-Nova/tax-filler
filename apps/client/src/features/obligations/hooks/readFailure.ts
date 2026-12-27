import { errorCodeOf, hasStatus } from '../../../api/query/apiError';

/**
 * Why nothing can be shown. `unavailable`: the year has no obligations in its rule pack, or the engine's flag is off
 * (404); the page says so, it is no failure. `offline`: the request layer found no connection.
 */
export type ReadFailure = 'unavailable' | 'offline' | 'error';

export function readFailure(error: unknown): ReadFailure {
  if (hasStatus(error, 404)) return 'unavailable';
  return errorCodeOf(error) === 'network' ? 'offline' : 'error';
}
