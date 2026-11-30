import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../providers';
import type { DataAccessEntry } from '../model/dataAccess';

export type DataAccessState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; rows: DataAccessEntry[]; next: string | null; loadingMore: boolean };

/** "Who saw my data": the first page on open, the next one on "show more". */
export function useDataAccess() {
  const { api } = useAuth();
  const [state, setState] = useState<DataAccessState>({ status: 'loading' });

  const load = useCallback(() => {
    setState({ status: 'loading' });
    api
      .dataAccess()
      .then((page) =>
        setState({ status: 'ready', rows: page.items, next: page.nextCursor, loadingMore: false }),
      )
      .catch(() => setState({ status: 'error' }));
  }, [api]);

  useEffect(load, [load]);

  const loadMore = useCallback(async () => {
    if (state.status !== 'ready' || state.next === null || state.loadingMore) return;
    const { rows, next } = state;
    setState({ ...state, loadingMore: true });
    try {
      const page = await api.dataAccess(next);
      setState({
        status: 'ready',
        rows: [...rows, ...page.items],
        next: page.nextCursor,
        loadingMore: false,
      });
    } catch {
      setState({ status: 'ready', rows, next, loadingMore: false });
    }
  }, [api, state]);

  return { state, reload: load, loadMore };
}
