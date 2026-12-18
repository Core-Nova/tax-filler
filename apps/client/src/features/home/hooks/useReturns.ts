import type { PackJurisdiction } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useRefetchOnScreenFocus } from '../../../api/query/useRefetchOnScreenFocus';
import { useAuth } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import type { CaseInfo } from '../../../interview/types';
import { casesQuery, jurisdictionsQuery } from '../api/homeQueries';
import { casesFromGraphql } from '../model/homeGraphql';
import { startChoices } from '../model/returns';
import { useHomeScreen } from './useHomeScreen';

export interface ReturnsState {
  cases: CaseInfo[];
  choices: PackJurisdiction[];
  failed: boolean;
  start: (j: PackJurisdiction) => void;
}

const NO_CASES: CaseInfo[] = [];

/**
 * The person's cases and the jurisdictions they may start (CY17). Any failure leaves both empty: Home then shows
 * only its usual single return, never an error for something extra. Both are shown together, once both are read.
 * With flag `bff.graphql` on the cases come from the `HomeScreen` operation (the request Home's view shares); the
 * jurisdictions stay REST, and a refused `cases` part is the same as a failed REST read.
 */
export function useReturns(signedIn: boolean): ReturnsState {
  const { api } = useAuth();
  const graphql = useFlag('bff.graphql');
  const cases = useQuery({ ...casesQuery(api), enabled: signedIn && !graphql });
  const listing = useQuery({ ...jurisdictionsQuery(api), enabled: signedIn });
  const read = useHomeScreen(signedIn && graphql);
  const refetchBoth = useCallback(() => {
    if (!graphql) void cases.refetch();
    void listing.refetch();
  }, [graphql, cases.refetch, listing.refetch]);
  const { refetch: refetchGraphql } = read;
  useRefetchOnScreenFocus(refetchBoth, signedIn);

  const [failed, setFailed] = useState(false);
  const create = useApiMutation({
    mutationFn: (j: PackJurisdiction) => api.createCase(j.taxYear, j.country),
    invalidates: [queryKeys.cases.all, queryKeys.home.all],
  });
  const start = useCallback(
    (j: PackJurisdiction) => {
      setFailed(false);
      create.mutate(j, {
        onError: () => setFailed(true),
        // the GraphQL cache is not the query cache the mutation invalidates
        onSuccess: () => graphql && refetchGraphql(),
      });
    },
    [create, graphql, refetchGraphql],
  );

  const known = graphql ? casesFromGraphql(read.data) : (cases.data ?? null);
  const ready = known !== null && listing.data !== undefined;
  const list = ready ? known : NO_CASES;
  return { cases: list, choices: startChoices(ready ? listing.data : null, list), failed, start };
}
