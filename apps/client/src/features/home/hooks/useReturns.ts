import type { PackJurisdiction } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useRefetchOnScreenFocus } from '../../../api/query/useRefetchOnScreenFocus';
import { useAuth } from '../../../providers';
import type { CaseInfo } from '../../../interview/types';
import { casesQuery, jurisdictionsQuery } from '../api/homeQueries';
import { startChoices } from '../model/returns';

export interface ReturnsState {
  cases: CaseInfo[];
  choices: PackJurisdiction[];
  failed: boolean;
  /** Starts a return; `onStarted` gets the new return, so Home can make it the one its main button continues. */
  start: (j: PackJurisdiction, onStarted?: (created: CaseInfo) => void) => void;
}

const NO_CASES: CaseInfo[] = [];

/**
 * The person's cases and the jurisdictions they may start (CY17). Any failure leaves both empty: Home then shows
 * only its usual single return, never an error for something extra. Both are shown together, once both are read.
 */
export function useReturns(signedIn: boolean): ReturnsState {
  const { api } = useAuth();
  const cases = useQuery({ ...casesQuery(api), enabled: signedIn });
  const listing = useQuery({ ...jurisdictionsQuery(api), enabled: signedIn });
  const refetchBoth = useCallback(() => {
    void cases.refetch();
    void listing.refetch();
  }, [cases.refetch, listing.refetch]);
  useRefetchOnScreenFocus(refetchBoth, signedIn);

  const [failed, setFailed] = useState(false);
  const create = useApiMutation({
    mutationFn: (j: PackJurisdiction) => api.createCase(j.taxYear, j.country),
    invalidates: [queryKeys.cases.all, queryKeys.home.all],
  });
  const start = useCallback(
    (j: PackJurisdiction, onStarted?: (created: CaseInfo) => void) => {
      setFailed(false);
      create.mutate(j, {
        onError: () => setFailed(true),
        onSuccess: (created) => onStarted?.(created),
      });
    },
    [create],
  );

  const ready = cases.data !== undefined && listing.data !== undefined;
  const list = ready ? cases.data : NO_CASES;
  return { cases: list, choices: startChoices(ready ? listing.data : null, list), failed, start };
}
