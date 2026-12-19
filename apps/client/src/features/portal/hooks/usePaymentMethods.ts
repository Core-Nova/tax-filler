import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useRefetchOnScreenFocus } from '../../../api/query/useRefetchOnScreenFocus';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import {
  type MethodKind,
  type PaymentAttempt,
  usePaymentMethodsApi,
} from '../api/paymentMethodsApi';
import { openCheckout } from '../model/open';
import { paymentOnItsWay, withAnswer } from '../model/paymentMethods';

/**
 * AF40: the saved cards and mandates of the contact's client groups. A refused read (the firm offers neither: 404) is
 * "not offered" and is not repeated; saving opens the payment provider's page (the method turns active once the
 * provider confirms it, so the list is asked again when the screen is back in focus); removing asks the list again.
 */
export function usePaymentMethods() {
  const api = usePaymentMethodsApi();
  const [problem, setProblem] = useState<string | null>(null);
  const list = useQuery({
    queryKey: queryKeys.portal.paymentMethods(),
    queryFn: () => api.list(),
    staleTime: STALE_MS.live,
    retry: false,
  });
  const save = useApiMutation<boolean, { clientId: string; kind: MethodKind }>({
    mutationFn: async ({ clientId, kind }) =>
      openCheckout((await api.save(clientId, kind)).setupUrl),
    invalidates: [queryKeys.portal.paymentMethods()],
    onError: (error) => setProblem(errorCodeOf(error)),
  });
  const remove = useApiMutation<void, string>({
    mutationFn: (id) => api.remove(id),
    invalidates: [queryKeys.portal.paymentMethods()],
    onError: (error) => setProblem(errorCodeOf(error)),
  });
  const add = useCallback(
    (clientId: string, kind: MethodKind) => {
      setProblem(null);
      save.mutate({ clientId, kind });
    },
    [save],
  );
  const drop = useCallback(
    (id: string) => {
      setProblem(null);
      remove.mutate(id);
    },
    [remove],
  );
  return {
    /** Undefined while loading; null when the firm offers no saved methods (or the read failed). */
    data: list.isError ? null : list.data,
    busy: save.isPending || remove.isPending,
    problem,
    add,
    drop,
  };
}

/** Asks again when the app comes back to the front (a phone has no window focus event; the bank's step ran elsewhere). */
function useRefetchOnAppActive(refetch: () => unknown, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => subscription.remove();
  }, [refetch, enabled]);
}

/**
 * AF40, OP14: the payments of one invoice with saved methods, and paying it with a saved card. One idempotency key per
 * payment: a repeat after a lost answer is the same payment; a new key only once the answer came back. While a payment
 * is open (pending, or waiting for the customer's step with the bank) the attempts are asked again when the screen or the
 * app comes back into focus; there is no timer. A charge refused with 409 `payment_in_progress` asks again at once.
 */
export function useInvoicePayment(invoiceId: string) {
  const api = usePaymentMethodsApi();
  const key = useRef(newIdempotencyKey());
  const [problem, setProblem] = useState<string | null>(null);
  const [answer, setAnswer] = useState<PaymentAttempt | null>(null);
  const attempts = useQuery({
    queryKey: queryKeys.portal.attempts(invoiceId),
    queryFn: async () => (await api.attempts(invoiceId)).items,
    staleTime: STALE_MS.live,
    retry: false,
  });
  const list = withAnswer(attempts.data ?? [], answer);
  const open = paymentOnItsWay(list);
  const refetch = attempts.refetch;
  useRefetchOnScreenFocus(refetch, open);
  useRefetchOnAppActive(refetch, open);
  const charge = useApiMutation<PaymentAttempt, string>({
    mutationFn: (methodId) => api.charge(invoiceId, methodId, key.current),
    invalidates: [queryKeys.portal.attempts(invoiceId)],
    onSuccess: (data) => {
      key.current = newIdempotencyKey();
      setAnswer(data);
    },
    onError: (error) => {
      if (error.status !== 0) key.current = newIdempotencyKey();
      setProblem(errorCodeOf(error));
      if (error.code === 'payment_in_progress') void refetch();
    },
  });
  const pay = useCallback(
    (methodId: string) => {
      setProblem(null);
      charge.mutate(methodId);
    },
    [charge],
  );
  return {
    attempts: list,
    paying: charge.isPending,
    problem,
    pay,
    reload: () => void refetch(),
  };
}
