import { useCallback, useState } from 'react';
import { recordRefundPaid } from '../api/refundsApi';
import { type PlanPurchase, problemText, referenceProblem } from '../model/refund';

export interface MarkPaid {
  reference: string;
  setReference: (value: string) => void;
  /** Shown once the person tried to confirm, or typed something not valid. */
  problem: string | undefined;
  busy: boolean;
  error: string | undefined;
  confirm: () => void;
}

/** The "Mark as paid" dialog's state: the reference typed, its check, the call and its error in plain words. */
export function useMarkPaid(purchase: PlanPurchase, onDone: () => void): MarkPaid {
  const [reference, setReference] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const trimmed = reference.trim();
  const problem = referenceProblem(trimmed);

  const confirm = useCallback(() => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    setError(undefined);
    recordRefundPaid(purchase.accountId, purchase.id, trimmed).then(
      () => {
        setBusy(false);
        onDone();
      },
      (failure: unknown) => {
        setBusy(false);
        setError(problemText(failure, 'pay'));
      },
    );
  }, [onDone, problem, purchase.accountId, purchase.id, trimmed]);

  return {
    reference,
    setReference,
    problem: tried || reference.length > 0 ? problem : undefined,
    busy,
    error,
    confirm,
  };
}
