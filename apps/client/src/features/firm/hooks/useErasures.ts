import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { REAUTHENTICATION_REQUIRED, useReauthentication } from '../../account';
import {
  ERASURE_POLL_MS,
  type Erasure,
  type ErasureRequestBody,
  erasureReadOutcome,
  firmMayGo,
  refusalKey,
} from '../model/erasure';
import { can } from '../model/more';
import { useFirm } from './FirmProvider';

type ErasureRead = 'loading' | 'ready' | 'hidden' | 'failed';

/**
 * The firm's deletion requests (V48), for partners (`client.offboard`; identity decides). A refused read (404: the flag
 * is off, or the firm is already gone; 403) is `hidden`. While the whole firm may go the list is read again every while.
 */
export function useErasures() {
  const { api, me } = useFirm();
  const partner = can(me, 'client.offboard');
  const read = useQuery({
    queryKey: queryKeys.firmErasure.list(),
    queryFn: () => api.erasures(),
    staleTime: STALE_MS.live,
    retry: false,
    enabled: partner,
    refetchInterval: (query) => (firmMayGo(query.state.data?.items) ? ERASURE_POLL_MS : false),
  });
  let state: ErasureRead = read.data ? 'ready' : 'loading';
  if (read.isError) state = erasureReadOutcome(read.error);
  if (!partner) state = 'hidden';
  return {
    state,
    items: read.data?.items,
    /** Refused after it could be read, while the whole firm was about to go: the workspace may be gone. */
    lost:
      read.isError && erasureReadOutcome(read.error) === 'hidden' && firmMayGo(read.data?.items),
    reload: () => void read.refetch(),
  };
}

export type Move =
  | { kind: 'ask'; body: ErasureRequestBody }
  | { kind: 'confirm'; id: string }
  | { kind: 'cancel'; id: string };

/**
 * One move at a time on the requests. A move refused for an old sign-in opens the password prompt and is NOT repeated
 * after it: the person presses the button again, so that Enter in the password field never starts a deletion.
 */
export function useErasureMoves() {
  const { api } = useFirm();
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const [signedInAgain, setSignedInAgain] = useState(false);
  const reauth = useReauthentication();
  const { ask: askPassword } = reauth;
  const move = useApiMutation<Erasure, Move>({
    mutationFn: (input) => {
      if (input.kind === 'ask') return api.requestErasure(input.body);
      if (input.kind === 'confirm') return api.confirmErasure(input.id);
      return api.cancelErasure(input.id);
    },
    invalidates: [queryKeys.firmErasure.list()],
    onError: (error) => {
      if (errorCodeOf(error) === REAUTHENTICATION_REQUIRED) {
        askPassword(() => {
          setSignedInAgain(true);
          return Promise.resolve();
        });
        return;
      }
      setProblem(refusalKey(error));
      void client.invalidateQueries({ queryKey: queryKeys.firmErasure.list() });
    },
  });
  const { mutate } = move;
  const run = useCallback(
    (input: Move) => {
      setProblem(null);
      setSignedInAgain(false);
      mutate(input);
    },
    [mutate],
  );
  return { run, busy: move.isPending, problem, signedInAgain, reauth };
}

export type ErasureMoves = ReturnType<typeof useErasureMoves>;
