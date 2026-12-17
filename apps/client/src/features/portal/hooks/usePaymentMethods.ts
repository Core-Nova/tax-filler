import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { newIdempotencyKey } from '../../../api/retryPolicy';
import {
  type MethodKind,
  type PaymentAttempt,
  usePaymentMethodsApi,
} from '../api/paymentMethodsApi';
import { openCheckout } from '../model/open';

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

/**
 * AF40: the payments of one invoice with saved methods, and paying it with a saved card. One idempotency key per
 * payment: a repeat after a lost answer is the same payment; a new key only once the answer came back.
 */
export function useInvoicePayment(invoiceId: string) {
  const api = usePaymentMethodsApi();
  const key = useRef(newIdempotencyKey());
  const [problem, setProblem] = useState<string | null>(null);
  const attempts = useQuery({
    queryKey: queryKeys.portal.attempts(invoiceId),
    queryFn: async () => (await api.attempts(invoiceId)).items,
    staleTime: STALE_MS.live,
    retry: false,
  });
  const charge = useApiMutation<PaymentAttempt, string>({
    mutationFn: (methodId) => api.charge(invoiceId, methodId, key.current),
    invalidates: [queryKeys.portal.attempts(invoiceId)],
    onSuccess: () => {
      key.current = newIdempotencyKey();
    },
    onError: (error) => {
      if (error.status !== 0) key.current = newIdempotencyKey();
      setProblem(errorCodeOf(error));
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
    attempts: attempts.data ?? [],
    paying: charge.isPending,
    problem,
    pay,
    reload: () => void attempts.refetch(),
  };
}
