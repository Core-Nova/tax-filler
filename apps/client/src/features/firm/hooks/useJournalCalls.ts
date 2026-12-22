import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { type JournalProblem, journalNoticeKey } from '../model/journal';

/** What a refused call leaves on screen: the sentence's key, values for it, and the file's issues (never cell text). */
export interface JournalNotice {
  key: string;
  values: Record<string, string>;
  problem: JournalProblem;
}

export type JournalResult<T> = { ok: true; value: T } | { ok: false; problem: JournalProblem };

function problemOf(e: ApiError): JournalProblem {
  const issues = e.details['issues'];
  return {
    status: e.status,
    code: e.code,
    issues: Array.isArray(issues) ? (issues as JournalProblem['issues']).slice(0, 5) : [],
  };
}

function valuesOf(e: ApiError): Record<string, string> {
  const unmapped = e.details['unmappedAccounts'];
  return Array.isArray(unmapped)
    ? { accounts: unmapped.join(', '), count: String(unmapped.length) }
    : {};
}

/**
 * Runs the calls of the journal card one at a time. A refused call becomes a notice (one sentence per code) and is
 * handed back so the caller can read again after a conflict; a call that never reached the server is the generic one.
 */
export function useJournalCalls() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<JournalNotice | null>(null);
  const running = useRef(false);

  const run = useCallback(async <T>(call: () => Promise<T>): Promise<JournalResult<T> | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setNotice(null);
    try {
      return { ok: true, value: await call() };
    } catch (e) {
      const problem =
        e instanceof ApiError ? problemOf(e) : { status: 0, code: 'generic', issues: [] };
      setNotice({
        key: journalNoticeKey(problem),
        values: e instanceof ApiError ? valuesOf(e) : {},
        problem,
      });
      return { ok: false, problem };
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  const say = useCallback((key: string) => {
    setNotice({ key, values: {}, problem: { status: 0, code: key, issues: [] } });
  }, []);
  const clear = useCallback(() => {
    setNotice(null);
  }, []);
  return { run, busy, notice, say, clear };
}

/** Starts a call whose outcome the screen reads from state: the promise is handled here, never left loose. */
export function fire(call: Promise<unknown>): void {
  call.catch(() => undefined);
}
