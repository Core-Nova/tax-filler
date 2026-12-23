import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { checkoutPlanPurchase } from '../api/planApi';
import { openCheckout } from '../api/openCheckout';

export interface PlanPaymentFlow {
  /** The purchase whose checkout is being opened. */
  payingId: string | undefined;
  /** The last failure, by purchase. */
  error: { id: string; code: string } | undefined;
  pay: (id: string) => void;
}

/**
 * "Pay" for a purchase (V31): asks the BFF for the provider's page and goes there. Nothing about a card passes the
 * app; the purchase turns paid through the provider's notice to billing and the list is read again on the way back.
 * A second press while the call runs is ignored. A 409 `payment_not_due` (paid meanwhile) reloads the list.
 */
export function usePlanPayment(): PlanPaymentFlow {
  const { api } = useAuth();
  const client = useQueryClient();
  const [payingId, setPayingId] = useState<string>();
  const [error, setError] = useState<{ id: string; code: string }>();
  const inflight = useRef(false);
  const { mutateAsync } = useApiMutation({
    mutationFn: (id: string) => checkoutPlanPurchase(api, id),
  });
  const failed = useCallback(
    (id: string, code: string) => {
      setError({ id, code });
      if (code === 'payment_not_due') {
        void client.invalidateQueries({ queryKey: queryKeys.account.planPurchases() });
      }
    },
    [client],
  );
  const pay = useCallback(
    (id: string) => {
      if (inflight.current) return;
      inflight.current = true;
      setPayingId(id);
      setError(undefined);
      void mutateAsync(id)
        .then(async (link) => {
          if (!(await openCheckout(link.checkoutUrl))) failed(id, 'bad_checkout_url');
        })
        .catch((e: unknown) => {
          failed(id, errorCodeOf(e));
        })
        .finally(() => {
          inflight.current = false;
          setPayingId(undefined);
        });
    },
    [mutateAsync, failed],
  );
  return { payingId, error, pay };
}
