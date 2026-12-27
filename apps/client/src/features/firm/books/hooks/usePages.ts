import { useCallback, useEffect, useRef, useState } from 'react';
import type { Load } from '../../../../api/query/useLoad';
import type { Page } from '../model/types';

interface PagesState<T> {
  status: 'loading' | 'error' | 'ready';
  items: T[];
  cursor: string | null;
  /** The next page is on its way, or could not be read. */
  more: 'idle' | 'loading' | 'error';
}

/** The first page as the gates of a screen take it; what was read before a failed "more" stays. */
function loadOf<T>({ status, items }: PagesState<T>): Load<T[]> {
  if (status === 'ready') return { status, data: items };
  return status === 'error' ? { status, code: 'generic' } : { status };
}

const start = <T>(): PagesState<T> => ({
  status: 'loading',
  items: [],
  cursor: null,
  more: 'idle',
});

/**
 * A list a page at a time. A new `key` starts over (another filter, another language); a new `stamp` reads the rows on
 * screen again and keeps them until the answer is there. Answers of an older question are dropped.
 */
export function usePages<T>(
  fetchPage: (cursor?: string) => Promise<Page<T>>,
  key: string,
  stamp = 0,
) {
  const [state, setState] = useState<PagesState<T>>(start);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const generation = useRef(0);
  const reading = useRef(false);
  const shown = useRef(0);
  shown.current = state.items.length;

  const first = useCallback(async (keep: boolean) => {
    const mine = ++generation.current;
    reading.current = false;
    const wanted = keep ? shown.current : 0;
    if (!keep) setState(start());
    try {
      const items: T[] = [];
      let cursor: string | null = null;
      do {
        const page: Page<T> = await fetchRef.current(cursor ?? undefined);
        if (mine !== generation.current) return;
        items.push(...page.items);
        cursor = page.nextCursor;
      } while (cursor && items.length < wanted);
      setState({ status: 'ready', items, cursor, more: 'idle' });
    } catch {
      if (mine !== generation.current) return;
      setState((s) => (s.status === 'ready' ? s : { ...start<T>(), status: 'error' }));
    }
  }, []);

  useEffect(() => {
    first(false).catch(() => undefined);
    return () => {
      generation.current += 1;
    };
  }, [first, key]);

  const seen = useRef(stamp);
  useEffect(() => {
    if (seen.current === stamp) return;
    seen.current = stamp;
    first(true).catch(() => undefined);
  }, [stamp, first]);

  const loadMore = useCallback(async () => {
    const { cursor } = state;
    if (!cursor || reading.current) return;
    const mine = generation.current;
    reading.current = true;
    setState((s) => ({ ...s, more: 'loading' }));
    try {
      const page = await fetchRef.current(cursor);
      if (mine !== generation.current) return;
      setState((s) => ({
        status: 'ready',
        items: [...s.items, ...page.items],
        cursor: page.nextCursor,
        more: 'idle',
      }));
    } catch {
      if (mine === generation.current) setState((s) => ({ ...s, more: 'error' }));
    } finally {
      if (mine === generation.current) reading.current = false;
    }
  }, [state]);

  const reload = useCallback(() => {
    first(state.status === 'ready').catch(() => undefined);
  }, [first, state.status]);

  return {
    load: loadOf(state),
    items: state.items,
    cursor: state.cursor,
    more: state.more,
    loadMore,
    reload,
  };
}
