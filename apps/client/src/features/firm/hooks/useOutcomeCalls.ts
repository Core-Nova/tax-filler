import { useCallback, useRef, useState } from 'react';
import type { Outcome } from '../../records';
import type { CallNotice } from '../model/callNotice';
import { guardKey } from '../model/pipeline';

/** The notice of a call that did not go through; null when it did. A call that failed to run is the generic one. */
async function noticeOf(call: () => Promise<Outcome>): Promise<CallNotice> {
  try {
    const outcome = await call();
    return outcome.ok ? null : guardKey(outcome.problem);
  } catch {
    return { key: 'firm.guard.failed', reload: false };
  }
}

/** Runs the calls of a record sheet's own card one at a time; a refused one becomes the notice. Nothing is repeated. */
export function useOutcomeCalls() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<CallNotice>(null);
  const running = useRef(false);
  const run = useCallback((call: () => Promise<Outcome>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice(null);
    void noticeOf(call).then((found) => {
      running.current = false;
      setBusy(false);
      setNotice(found);
    });
  }, []);
  return { busy, notice, run };
}
