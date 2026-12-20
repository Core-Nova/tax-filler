import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { withdrawFromPlan } from '../api/planApi';
import { type PlanPurchase, withdrawalBody } from '../model/plans';

export interface WithdrawalFlow {
  /** The purchase whose confirmation step is open. */
  confirmingId: string | null;
  busy: boolean;
  /** The last failure, kept next to the purchase it was for. */
  error: { id: string; code: string } | undefined;
  /** The purchase just withdrawn: the statement was received. */
  received: PlanPurchase | undefined;
  ask: (id: string) => void;
  cancel: () => void;
  confirm: () => void;
}

/**
 * "Withdraw from the contract here" (V14): ask, confirm, post the statement once. A second press while the call runs is
 * ignored; after a failure the list is read again (a period that ended turns the control off).
 */
export function useWithdrawal(): WithdrawalFlow {
  const { api } = useAuth();
  const client = useQueryClient();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState<WithdrawalFlow['error']>();
  const [received, setReceived] = useState<PlanPurchase>();
  const send = useApiMutation({
    mutationFn: (id: string) => withdrawFromPlan(api, id, withdrawalBody()),
    invalidates: [queryKeys.account.planPurchases()],
  });

  const ask = useCallback((id: string) => {
    setError(undefined);
    setReceived(undefined);
    setConfirmingId(id);
  }, []);
  const cancel = useCallback(() => {
    setConfirmingId(null);
  }, []);

  const confirm = useCallback(() => {
    if (confirmingId === null || send.isPending) return;
    const id = confirmingId;
    setError(undefined);
    void send.mutateAsync(id).then(
      (purchase) => {
        setReceived(purchase);
        setConfirmingId(null);
      },
      (e: unknown) => {
        setError({ id, code: errorCodeOf(e) });
        setConfirmingId(null);
        void client.invalidateQueries({ queryKey: queryKeys.account.planPurchases() });
      },
    );
  }, [confirmingId, send, client]);

  return { confirmingId, busy: send.isPending, error, received, ask, cancel, confirm };
}
