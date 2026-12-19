import { useCallback, useEffect, useState } from 'react';
import { listArticles, listInbox } from '../api/helpcenterApi';
import {
  type ArticleSummary,
  type InboxRow,
  type SupportStatus,
  helpProblemText,
} from '../model/helpcenter';

export type Loaded<T> =
  { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; data: T };

/** A list that loads on mount, whenever [load] changes, and again on `reload()`. */
function useList<T>(load: () => Promise<T>): { state: Loaded<T>; reload: () => void } {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    load().then(
      (data) => current && setState({ status: 'ready', data }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: helpProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [load, round]);
  const reload = useCallback(() => setRound((r) => r + 1), []);
  return { state, reload };
}

/** Every article, drafts included. */
export function useArticles() {
  return useList<ArticleSummary[]>(listArticles);
}

/** The inbox in one status, oldest first. */
export function useInbox(status: SupportStatus) {
  const load = useCallback(() => listInbox(status), [status]);
  return useList<InboxRow[]>(load);
}
