import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { endPlanContract } from '../api/planApi';
import type { PlanPurchase } from '../model/plans';

export interface EndingFlow {
  /** The purchase whose confirmation step is open. */
  confirmingId: string | null;
  busy: boolean;
  error: { id: string; code: string } | undefined;
  /** The purchase just ended. */
  ended: PlanPurchase | undefined;
  ask: (id: string) => void;
  cancel: () => void;
  confirm: () => void;
}

/** "End the contract" (V42): ask, one confirmation, send once; then the list and the closing check are read again. */
export function useEnding(): EndingFlow {
  const { api } = useAuth();
  const client = useQueryClient();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<EndingFlow['error']>();
  const [ended, setEnded] = useState<PlanPurchase>();
  const inflight = useRef(false);
  const send = useApiMutation({
    mutationFn: (id: string) => endPlanContract(api, id),
    invalidates: [queryKeys.account.planPurchases(), queryKeys.account.planClosing()],
  });
  const ask = useCallback((id: string) => {
    setError(undefined);
    setEnded(undefined);
    setConfirmingId(id);
  }, []);
  const cancel = useCallback(() => {
    setConfirmingId(null);
  }, []);
  const confirm = useCallback(() => {
    if (confirmingId === null || inflight.current) return;
    inflight.current = true;
    const id = confirmingId;
    setError(undefined);
    void send
      .mutateAsync(id)
      .finally(() => {
        inflight.current = false;
      })
      .then(
        (purchase) => {
          setEnded(purchase);
          setConfirmingId(null);
        },
        (e: unknown) => {
          setError({ id, code: errorCodeOf(e) });
          setConfirmingId(null);
          void client.invalidateQueries({ queryKey: queryKeys.account.planPurchases() });
        },
      );
  }, [confirmingId, send, client]);
  return { confirmingId, busy: send.isPending, error, ended, ask, cancel, confirm };
}
