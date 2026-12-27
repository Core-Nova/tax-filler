import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../../../api/client';
import type { ApiErrorLike } from '../model/apiError';
import type { CallNotice } from '../model/notices';

/** Starts work from an event handler; the work reports its own failures as a notice. */
export function fire(work: Promise<unknown>): void {
  work.catch(() => undefined);
}

const FAILED: ApiErrorLike = { status: 0, code: 'failed', errors: [], details: {} };

/**
 * Runs the writes of an accounting screen one at a time. The answer comes back to the caller, or undefined when the call
 * was refused (the notice then says why, in the words of [say]) or another one is still running. No write is repeated.
 * [say] is a function of the module, not made in the render.
 */
export function useCalls<N extends CallNotice = CallNotice>(say: (problem: ApiErrorLike) => N) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<N | null>(null);
  const running = useRef(false);
  const run = useCallback(
    async <T>(call: () => Promise<T>): Promise<{ value: T } | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      setNotice(null);
      try {
        return { value: await call() };
      } catch (e) {
        setNotice(say(e instanceof ApiError ? e : FAILED));
        return undefined;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [say],
  );
  const clear = useCallback(() => {
    setNotice(null);
  }, []);
  return { run, busy, notice, clear };
}
