import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../../../api/client';
import { type VatNotice, vatNotice } from '../model/notices';

const FAILED: VatNotice = { key: 'firm.vat.problem.failed', reload: false, missing: [] };

/** Starts work from an event handler; the work reports its own failures as a notice. */
export function fire(work: Promise<unknown>): void {
  work.catch(() => undefined);
}

/**
 * Runs the writes of a VAT screen one at a time. The answer comes back to the caller, or undefined when the call was
 * refused (the notice then says why) or another one is still running. No write is repeated.
 */
export function useVatCalls() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<VatNotice | null>(null);
  const running = useRef(false);
  const run = useCallback(async <T>(call: () => Promise<T>): Promise<{ value: T } | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    setNotice(null);
    try {
      return { value: await call() };
    } catch (e) {
      setNotice(e instanceof ApiError ? vatNotice(e) : FAILED);
      return undefined;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  const clear = useCallback(() => {
    setNotice(null);
  }, []);
  return { run, busy, notice, clear };
}
