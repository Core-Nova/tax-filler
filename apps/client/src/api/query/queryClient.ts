/**
 * The query client of the app: the defaults every query and mutation starts from. A query states only what differs
 * (`staleTime` by the kind of resource).
 *
 * - Reads are repeated by `queryRetry.ts` (twice at most, only for network, 408, 429 and 5xx).
 * - A change is never repeated by the query client: a POST that may be repeated carries an `Idempotency-Key` and is
 *   repeated by the request layer (client.ts), which alone knows when that is safe.
 * - `networkMode: 'always'`: the request layer decides what a missing connection is (`ApiError(0, 'network')`) and
 *   reports it to the connection banner; the query client does not pause on its own idea of "offline".
 * - Refetch when the window is focused again on the web; a phone refetches when its screen comes into focus (the hook
 *   asks, see `useRefetchOnScreenFocus`).
 */
import { MutationCache, QueryClient } from '@tanstack/react-query';
import { queryRetryDelay, shouldRetryQuery } from './queryRetry';

const SECOND = 1000;

/** How long an answer counts as fresh, by the kind of resource. */
export const STALE_MS = {
  /** What the person acts on and others can change: asked again on every mount. */
  live: 0,
  /** Lists that change rarely by the person's own hand: reused for a short while. */
  list: 30 * SECOND,
  /** Reference data (the countries and years on offer): hardly changes in a session. */
  reference: 10 * 60 * SECOND,
} as const;

export type StaleKind = keyof typeof STALE_MS;

/** [web]: refetch when the browser window is focused again (a phone has no such event; its screens ask themselves). */
export function createQueryClient(web: boolean): QueryClient {
  return new QueryClient({
    mutationCache: new MutationCache(),
    defaultOptions: {
      queries: {
        staleTime: STALE_MS.live,
        gcTime: 5 * 60 * SECOND,
        retry: shouldRetryQuery,
        retryDelay: queryRetryDelay,
        refetchOnWindowFocus: web,
        refetchOnReconnect: true,
        networkMode: 'always',
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}
