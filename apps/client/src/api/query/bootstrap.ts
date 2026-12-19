/**
 * The bootstrap answer (`GET /api/v1/bootstrap`, GQ06) in the app's query cache. The providers store it once per
 * sign-in or reload; the entry gates read their part from it instead of asking again. `me` lives in the auth state and
 * the flags in the flag store, so those screens do not ask either. Later refreshes use the separate endpoints.
 */
import type { Bootstrap } from '@taxfiller/api-types';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

export const BOOTSTRAP_KEY = ['bootstrap'] as const;

export function storeBootstrap(queries: QueryClient, answer: Bootstrap): void {
  queries.setQueryData(BOOTSTRAP_KEY, answer);
}

/** The part as it was when the screen mounted; undefined when the bootstrap did not carry it (ask the endpoint). */
export function useBootstrapPart<K extends 'firm' | 'portal'>(key: K): Bootstrap[K] | undefined {
  const queries = useQueryClient();
  const [part] = useState(() => {
    const answer = queries.getQueryData<Bootstrap>(BOOTSTRAP_KEY)?.[key];
    return answer?.status === 'unavailable' ? undefined : answer;
  });
  return part;
}
