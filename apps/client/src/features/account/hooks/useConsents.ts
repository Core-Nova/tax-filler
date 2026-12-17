import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { consentsQuery } from '../api/accountQueries';
import type { ConsentPurpose, Consents } from '../model/consents';

export type ConsentsState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; consents: Consents };

/**
 * The consents of the account (D15) and the decisions the person can make on them. A 403 (someone acting for the
 * owner) or 404 hides them: consents are the owner's own. Errors are codes for `errorText`.
 */
export function useConsents() {
  const { api } = useAuth();
  const client = useQueryClient();
  const query = useQuery(consentsQuery(api));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const load = useCallback(() => void query.refetch(), [query.refetch]);
  const state: ConsentsState = query.data
    ? { status: 'ready', consents: query.data }
    : query.isError
      ? { status: hasStatus(query.error, 403, 404) ? 'hidden' : 'error' }
      : { status: 'loading' };

  const send = useApiMutation({
    mutationFn: (body: Parameters<typeof api.decideConsent>[0]) => api.decideConsent(body),
    // the answer is the new state of every consent: store it instead of asking again
    onSuccess: (consents) => void client.setQueryData(queryKeys.account.consents(), consents),
  });

  const decide = useCallback(
    async (purpose: ConsentPurpose, decision: 'given' | 'withdrawn') => {
      setBusy(purpose.purpose);
      setError(undefined);
      try {
        const version =
          decision === 'given'
            ? purpose.currentVersion
            : (purpose.version ?? purpose.currentVersion);
        await send.mutateAsync({ purpose: purpose.purpose, version, decision });
      } catch (e) {
        setError(errorCodeOf(e));
        if (hasStatus(e, 409)) load();
      } finally {
        setBusy(null);
      }
    },
    [send, load],
  );

  return { state, busy, error, decide, reload: load };
}
