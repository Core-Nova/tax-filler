import type { FirmSearchResult } from '@taxfiller/api-types';
import { useEffect, useRef, useState } from 'react';
import { SEARCH_DELAY_MS, canSearch } from '../model/search';
import { useFirm } from './FirmProvider';

export type SearchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; result: FirmSearchResult };

/** The global search: asks the server after a short pause once there are two characters; an older answer is dropped. */
export function useSearch(text: string, delayMs = SEARCH_DELAY_MS) {
  const { api } = useFirm();
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const generation = useRef(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const mine = ++generation.current;
    if (!canSearch(text)) {
      setState({ status: 'idle' });
      return undefined;
    }
    setState({ status: 'loading' });
    const timer = setTimeout(() => {
      api
        .search(text.trim())
        .then((result) => mine === generation.current && setState({ status: 'ready', result }))
        .catch(() => mine === generation.current && setState({ status: 'error' }));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [api, text, delayMs, attempt]);

  return { state, retry: () => setAttempt((n) => n + 1) };
}
