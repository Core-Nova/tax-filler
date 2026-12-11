import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFirm } from './FirmProvider';

export const PAGE_SIZE = 30;
export const SEARCH_DELAY_MS = 250;

export type ClientList =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: RecordEnvelope[]; next: string | null; more: boolean };

/** The client list: searched by name after a short pause, paged by cursor as the list scrolls. */
export function useClientList(delayMs = SEARCH_DELAY_MS) {
  const { api } = useFirm();
  const [query, setQuery] = useState('');
  const [list, setList] = useState<ClientList>({ status: 'loading' });
  const generation = useRef(0);

  const load = useCallback(
    (q: string) => {
      const mine = ++generation.current;
      api
        .list('clients', { ...(q.trim() ? { q: q.trim() } : {}), limit: PAGE_SIZE })
        .then((page) => {
          if (mine === generation.current) {
            setList({ status: 'ready', items: page.items, next: page.nextCursor, more: false });
          }
        })
        .catch(() => {
          if (mine === generation.current) setList({ status: 'error' });
        });
    },
    [api],
  );

  useEffect(() => {
    const timer = setTimeout(() => load(query), query === '' ? 0 : delayMs);
    return () => clearTimeout(timer);
  }, [query, load, delayMs]);

  const loadMore = useCallback(() => {
    if (list.status !== 'ready' || !list.next || list.more) return;
    const mine = generation.current;
    const { items, next } = list;
    setList({ ...list, more: true });
    api
      .list('clients', {
        ...(query.trim() ? { q: query.trim() } : {}),
        cursor: next,
        limit: PAGE_SIZE,
      })
      .then((page) => {
        if (mine !== generation.current) return;
        setList({
          status: 'ready',
          items: [...items, ...page.items],
          next: page.nextCursor,
          more: false,
        });
      })
      .catch(() => {
        if (mine === generation.current) setList({ status: 'ready', items, next, more: false });
      });
  }, [api, list, query]);

  const retry = useCallback(() => {
    setList({ status: 'loading' });
    load(query);
  }, [load, query]);

  return { query, setQuery, list, loadMore, retry };
}
