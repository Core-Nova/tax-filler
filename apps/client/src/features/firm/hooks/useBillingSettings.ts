import { queryOptions, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import type { BffFirmApi } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';

export type BillingSettings = BffFirmApi.components['schemas']['BillingSettings'];

const PATH = '/api/firm/v1/billing-settings';

/** `GET /api/firm/v1/billing-settings`: billing-service's settings of the firm (404 while `firm.billing` is off). */
export const billingSettingsQuery = (api: Pick<Api, 'request'>) =>
  queryOptions({
    queryKey: queryKeys.firmBilling.settings(),
    queryFn: () => api.request<BillingSettings>('GET', PATH, undefined, { retries: 0 }),
    staleTime: STALE_MS.list,
    retry: false,
  });

/**
 * AF40: the firm's billing settings for those who manage the firm: the pause of work on clients with an overdue
 * invoice (and after how many days) and the direct-debit pre-notification days. A refused read hides the card; a
 * change stores the answer (the settings as they are now).
 */
export function useBillingSettings() {
  const { api } = useAuth();
  const [problem, setProblem] = useState<string | null>(null);
  const read = useQuery(billingSettingsQuery(api));
  const save = useApiMutation<BillingSettings, BillingSettings>({
    mutationFn: (change) => api.request<BillingSettings>('PUT', PATH, change),
    invalidates: [queryKeys.firmBilling.settings()],
    onError: (error) => setProblem(errorCodeOf(error)),
  });
  const change = useCallback(
    (next: BillingSettings) => {
      setProblem(null);
      save.mutate(next);
    },
    [save],
  );
  return {
    /** Undefined while loading, null when billing is not on for the firm (or the read failed). */
    settings: read.isError ? null : read.data,
    saving: save.isPending,
    problem,
    change,
  };
}
