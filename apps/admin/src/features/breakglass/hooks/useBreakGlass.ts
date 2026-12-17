import { useCallback, useEffect, useState } from 'react';
import { activeAccess, endAccess, openAccess } from '../api/breakGlassApi';
import { type BreakGlassOpen, breakGlassProblemText } from '../model/breakGlass';
import { ApiError } from '../../../api/http';

export type ListState<T> =
  { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; items: T[] };

/** Loads a list once and again on `reload`. */
export function useList<T>(load: () => Promise<T[]>): { state: ListState<T>; reload: () => void } {
  const [state, setState] = useState<ListState<T>>({ status: 'loading' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    load().then(
      (items) => current && setState({ status: 'ready', items }),
      (error: unknown) =>
        current && setState({ status: 'failed', message: breakGlassProblemText(error) }),
    );
    return () => {
      current = false;
    };
  }, [load, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { state, reload };
}

/** The current time, ticking every `everyMs`, for the banner's time left. */
export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

export interface ActiveAccess {
  /** undefined while loading, null when nothing is open */
  active: BreakGlassOpen | null | undefined;
  error: string | undefined;
  open: (id: string) => Promise<void>;
  end: () => Promise<void>;
  /** The BFF said the session is over (expired): forget it locally. */
  forget: (message?: string) => void;
}

/** The emergency access open in this admin session: read on mount, opened and ended through the BFF. */
export function useActiveAccess(): ActiveAccess {
  const [active, setActive] = useState<BreakGlassOpen | null | undefined>(undefined);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let current = true;
    activeAccess().then(
      (open) => current && setActive(open),
      (e: unknown) => {
        if (!current) return;
        setActive(null);
        if (!(e instanceof ApiError && (e.status === 404 || e.status === 410))) {
          setError(breakGlassProblemText(e));
        }
      },
    );
    return () => {
      current = false;
    };
  }, []);

  const open = useCallback(async (id: string) => {
    setError(undefined);
    try {
      setActive(await openAccess(id));
    } catch (e) {
      setError(breakGlassProblemText(e));
    }
  }, []);

  const end = useCallback(async () => {
    if (!active) return;
    setError(undefined);
    try {
      await endAccess(active.id);
    } catch (e) {
      // the BFF drops the token before it asks identity, so the access is over either way
      setError(breakGlassProblemText(e));
    }
    setActive(null);
  }, [active]);

  const forget = useCallback((message?: string) => {
    setActive(null);
    setError(message);
  }, []);

  return { active, error, open, end, forget };
}
