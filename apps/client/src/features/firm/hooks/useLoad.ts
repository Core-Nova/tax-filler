import { useCallback, useEffect, useRef, useState } from 'react';

export type Load<T> =
  { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready'; data: T };

function codeOf(e: unknown): string {
  return e instanceof Error && 'code' in e ? String((e as { code: unknown }).code) : 'generic';
}

/**
 * Loads on mount, and again when `key` changes (the language, the week: the old data is dropped) and on `reload`
 * (a failed reload keeps what was shown). Answers of an older read, or after unmount, are dropped.
 */
export function useLoad<T>(fetcher: () => Promise<T>, key = '') {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  const generation = useRef(0);

  const read = useCallback(() => {
    const mine = ++generation.current;
    fetchRef
      .current()
      .then((data) => mine === generation.current && setState({ status: 'ready', data }))
      .catch((e: unknown) => {
        if (mine !== generation.current) return;
        setState((prev) => (prev.status === 'ready' ? prev : { status: 'error', code: codeOf(e) }));
      });
  }, []);

  useEffect(() => {
    setState({ status: 'loading' });
    read();
    return () => {
      generation.current += 1;
    };
  }, [read, key]);

  const reload = useCallback(() => {
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    read();
  }, [read]);

  return { state, reload };
}
