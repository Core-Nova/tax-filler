import { useCallback, useRef, useState } from 'react';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import { type BillingRefusal, billingRefusal } from '../model/invoiceDocs';

/**
 * One billing write at a time; a refusal is kept in full (billing-service names the missing details and the lines),
 * unlike the generic record calls, and `onDone` reads again after an accepted one or when the record changed.
 */
export function useInvoiceCall(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<BillingRefusal | null>(null);
  const running = useRef(false);
  const run = useCallback(
    async (call: () => Promise<unknown>): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setBusy(true);
      setRefusal(null);
      try {
        await call();
        onDone();
        return true;
      } catch (e) {
        setRefusal(billingRefusal(e));
        return false;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [onDone],
  );
  return { run, busy, refusal };
}

/** The `Idempotency-Key` of a note: the same while its content is the same, so a repeat answers the first note. */
export function useContentKey() {
  const last = useRef<{ content: string; key: string } | null>(null);
  return useCallback((content: unknown): string => {
    const text = JSON.stringify(content);
    if (last.current?.content !== text) {
      last.current = { content: text, key: newIdempotencyKey() };
    }
    return last.current.key;
  }, []);
}
