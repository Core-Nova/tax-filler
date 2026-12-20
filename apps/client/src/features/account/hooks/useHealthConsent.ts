import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { consentsQuery } from '../api/accountQueries';
import {
  HEALTH_PURPOSE,
  type HealthConsentStatus,
  healthConsentStatus,
  healthConsentVersion,
} from '../model/healthConsent';

interface HealthConsent {
  /** The client flag `consent.health_data`; off, nothing asks for the consent. */
  enabled: boolean;
  status: HealthConsentStatus;
  /** True while a decision is being saved. */
  saving: boolean;
  /** Error code of the last failed decision, for `errorText`. */
  error: string | undefined;
  /** Records "given" for the version in force; resolves true when it was saved. */
  give: () => Promise<boolean>;
  /** Asks identity again (the consent may have been withdrawn in another tab). */
  refresh: () => void;
  reload: () => void;
}

/** `unavailable`: identity refused to show the consents (403: someone acting for the owner, or 404). */
function failureOf(isError: boolean, error: unknown): 'none' | 'unavailable' | 'error' {
  if (!isError) return 'none';
  return hasStatus(error, 403, 404) ? 'unavailable' : 'error';
}

/**
 * V13: where the health-data consent stands and the one decision the questionnaire makes on it (give). It shares the
 * consents query of the account page, so a decision shows in both. Nothing is read while the flag is off.
 */
export function useHealthConsent(): HealthConsent {
  const { api } = useAuth();
  const client = useQueryClient();
  const enabled = useFlag('consent.health_data');
  const query = useQuery({ ...consentsQuery(api), enabled });
  const [error, setError] = useState<string>();
  const failure = failureOf(query.isError, query.error);
  const send = useApiMutation({
    mutationFn: (version: string) =>
      api.decideConsent({ purpose: HEALTH_PURPOSE, version, decision: 'given' }),
    onSuccess: (consents) => void client.setQueryData(queryKeys.account.consents(), consents),
  });
  const give = useCallback(async () => {
    setError(undefined);
    try {
      await send.mutateAsync(healthConsentVersion(query.data));
      return true;
    } catch (e) {
      setError(errorCodeOf(e));
      // a text newer than the one shown: read the purposes again
      if (hasStatus(e, 409)) void query.refetch();
      return false;
    }
  }, [send, query]);
  const refresh = useCallback(
    () => void client.invalidateQueries({ queryKey: queryKeys.account.consents() }),
    [client],
  );
  const reload = useCallback(() => void query.refetch(), [query]);
  return {
    enabled,
    status: enabled ? healthConsentStatus(query.data, failure) : 'given',
    saving: send.isPending,
    error,
    give,
    refresh,
    reload,
  };
}
