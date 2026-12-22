import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../providers';
import { HttpNoticesApi, type NoticesApi } from '../api/noticesApi';
import { cursorOf, hasMore, type NoticeCatalogue, type SentNotice } from '../model/notices';

export function useHttpNoticesApi(): NoticesApi {
  const { api } = useAuth();
  return useMemo(() => new HttpNoticesApi(api), [api]);
}

export type NoticesState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: SentNotice[]; more: boolean; catalogue: NoticeCatalogue | null };

/**
 * The list, newest first: the first page on mount (and on `reload`), older pages appended by `loadMore`. The catalogue is
 * read only when the BFF says it could not put the texts in (`partial: catalogue`); a failed catalogue read leaves the keys in plain words.
 */
export function useNotices(api: NoticesApi, lang: string) {
  const [state, setState] = useState<NoticesState>({ kind: 'loading' });
  const [paging, setPaging] = useState(false);
  const [pagingFailed, setPagingFailed] = useState(false);
  const generation = useRef(0);

  const reload = useCallback(() => {
    const mine = ++generation.current;
    setState({ kind: 'loading' });
    api
      .sent()
      .then(async (page) => {
        const catalogue = page.partial?.includes('catalogue')
          ? await api.catalogue().catch(() => null)
          : null;
        if (mine === generation.current)
          setState({ kind: 'ready', items: page.items, more: hasMore(page.items), catalogue });
      })
      .catch(() => {
        if (mine === generation.current) setState({ kind: 'error' });
      });
  }, [api]);

  useEffect(() => {
    reload();
    return () => {
      generation.current += 1;
    };
  }, [reload, lang]);

  const loadMore = useCallback(async () => {
    if (state.kind !== 'ready') return;
    const before = cursorOf(state.items);
    setPaging(true);
    setPagingFailed(false);
    try {
      const page = await api.sent(before);
      setState({ ...state, items: [...state.items, ...page.items], more: hasMore(page.items) });
    } catch {
      setPagingFailed(true);
    } finally {
      setPaging(false);
    }
  }, [api, state]);

  const [readFailed, setReadFailed] = useState(false);
  const markRead = useCallback(
    async (notice: SentNotice) => {
      if (!notice.inboxItemId) return;
      setReadFailed(false);
      try {
        await api.markRead(notice.inboxItemId);
        const readAt = new Date().toISOString();
        setState((now) =>
          now.kind === 'ready'
            ? {
                ...now,
                items: now.items.map((n) =>
                  n.eventId === notice.eventId ? { ...n, read: true, readAt } : n,
                ),
              }
            : now,
        );
      } catch {
        setReadFailed(true);
      }
    },
    [api],
  );

  return { state, paging, pagingFailed, readFailed, reload, loadMore, markRead };
}
