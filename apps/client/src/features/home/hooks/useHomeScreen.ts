import type { CombinedError } from '@urql/core';
import { useCallback, useRef } from 'react';
import { HomeScreenDocument, type HomeScreenQuery } from '../../../graphql/generated';
import { useGraphqlQuery } from '../../../graphql/useGraphqlQuery';

export interface HomeScreenRead {
  data: HomeScreenQuery | undefined;
  error: CombinedError | undefined;
  fetching: boolean;
  /** Asks the BFF again, past the cache. */
  refetch: () => void;
  /** The same, unless a request is already on its way (a screen coming back into focus while it loads). */
  refresh: () => void;
}

/**
 * The `HomeScreen` operation (one request for the stages, the returns and the portal to-dos), read through the
 * normalised cache. Paused until [active]; the taxpayer Home's two hooks share the one request (same document, same key).
 */
export function useHomeScreen(active: boolean): HomeScreenRead {
  const [result, execute] = useGraphqlQuery(HomeScreenDocument, !active);
  const refetch = useCallback(() => execute('network-only'), [execute]);
  const busy = useRef(false);
  busy.current = result.fetching;
  const refresh = useCallback(() => {
    if (!busy.current) refetch();
  }, [refetch]);
  return { data: result.data, error: result.error, fetching: result.fetching, refetch, refresh };
}
