import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { type AcceptBody, useProposalsApi } from '../api/proposalsApi';

/** AF32: the proposals sent to the contact. A refused read (the firm has the flow off: 404) is not repeated. */
export function useProposalList(client?: string) {
  const api = useProposalsApi();
  return useQuery({
    queryKey: queryKeys.portal.proposals(client ?? ''),
    queryFn: () => api.list(client),
    staleTime: STALE_MS.live,
    retry: false,
  });
}

/** One proposal; reading it marks it viewed, so it is read once per visit. */
export function useProposal(id: string) {
  const api = useProposalsApi();
  const [problem, setProblem] = useState<string | null>(null);
  const read = useQuery({
    queryKey: queryKeys.portal.proposal(id),
    queryFn: () => api.get(id),
    staleTime: STALE_MS.live,
    retry: false,
  });
  const invalidates = [queryKeys.portal.proposal(id), queryKeys.portal.proposals('')];
  const accept = useApiMutation<unknown, AcceptBody>({
    mutationFn: (body) => api.accept(id, body),
    invalidates,
    onError: (error) => setProblem(errorCodeOf(error)),
  });
  const decline = useApiMutation<unknown, string>({
    mutationFn: (reason) => api.decline(id, reason),
    invalidates,
    onError: (error) => setProblem(errorCodeOf(error)),
  });
  const accepting = useCallback(
    (body: AcceptBody) => {
      setProblem(null);
      accept.mutate(body);
    },
    [accept],
  );
  const declining = useCallback(
    (reason: string) => {
      setProblem(null);
      decline.mutate(reason);
    },
    [decline],
  );
  return {
    read,
    busy: accept.isPending || decline.isPending,
    problem,
    accept: accepting,
    decline: declining,
  };
}
