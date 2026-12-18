import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { sessionsQuery } from '../api/accountQueries';
import { orderSessions } from '../model/format';
import type { SessionRow } from '../model/types';

export type SessionsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: SessionRow[] };

/**
 * The signed-in devices, with "sign out" for one, for all others (G17, this device stays) and for all. Errors are codes for
 * `errorText`; `othersEnded` is how many devices the last "sign out all others" ended.
 */
export function useSessions(onSignedOutEverywhere: () => void) {
  const { api } = useAuth();
  const query = useQuery(sessionsQuery(api));
  const [busy, setBusy] = useState<string | 'all' | 'others' | null>(null);
  const [error, setError] = useState<string>();
  const [othersEnded, setOthersEnded] = useState<number>();

  const rows = useMemo(
    () => (query.data ? orderSessions(query.data.sessions) : undefined),
    [query.data],
  );
  const state: SessionsState = rows
    ? { status: 'ready', rows }
    : query.isError
      ? { status: 'error' }
      : { status: 'loading' };
  const load = useCallback(() => void query.refetch(), [query.refetch]);

  const endOne = useApiMutation({
    // a session that is already gone is as good as ended
    mutationFn: async (id: string) => {
      try {
        await api.signOutSession(id);
      } catch (e) {
        if (!hasStatus(e, 404)) throw e;
      }
    },
    invalidates: [queryKeys.account.sessions()],
  });
  const endAll = useApiMutation({ mutationFn: () => api.signOutEverywhere() });
  const endOthers = useApiMutation({
    mutationFn: () => api.signOutOtherSessions(),
    invalidates: [queryKeys.account.sessions()],
  });

  const signOutOne = useCallback(
    async (id: string) => {
      setBusy(id);
      setError(undefined);
      try {
        await endOne.mutateAsync(id);
      } catch (e) {
        setError(errorCodeOf(e));
        load();
      } finally {
        setBusy(null);
      }
    },
    [endOne, load],
  );

  const signOutOthers = useCallback(async () => {
    setBusy('others');
    setError(undefined);
    setOthersEnded(undefined);
    try {
      const { ended } = await endOthers.mutateAsync();
      setOthersEnded(ended);
    } catch (e) {
      setError(errorCodeOf(e));
      load();
    } finally {
      setBusy(null);
    }
  }, [endOthers, load]);

  const signOutAll = useCallback(async () => {
    setBusy('all');
    setError(undefined);
    try {
      await endAll.mutateAsync();
      onSignedOutEverywhere();
    } catch (e) {
      setError(errorCodeOf(e));
      setBusy(null);
    }
  }, [endAll, onSignedOutEverywhere]);

  return { state, busy, error, othersEnded, signOutOne, signOutOthers, signOutAll, reload: load };
}
