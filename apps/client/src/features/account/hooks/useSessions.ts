import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { orderSessions } from '../model/format';
import type { SessionRow } from '../model/types';

export type SessionsState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: SessionRow[] };

/** The signed-in devices, with "sign out" for one and for all. Errors are codes for `errorText`. */
export function useSessions(onSignedOutEverywhere: () => void) {
  const { api } = useAuth();
  const [state, setState] = useState<SessionsState>({ status: 'loading' });
  const [busy, setBusy] = useState<string | 'all' | null>(null);
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    api
      .accountSessions()
      .then((list) => setState({ status: 'ready', rows: orderSessions(list.sessions) }))
      .catch(() => setState({ status: 'error' }));
  }, [api]);

  useEffect(load, [load]);

  const signOutOne = useCallback(
    async (id: string) => {
      setBusy(id);
      setError(undefined);
      try {
        await api.signOutSession(id);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) setError(codeOf(e));
      } finally {
        setBusy(null);
      }
      load();
    },
    [api, load],
  );

  const signOutAll = useCallback(async () => {
    setBusy('all');
    setError(undefined);
    try {
      await api.signOutEverywhere();
      onSignedOutEverywhere();
    } catch (e) {
      setError(codeOf(e));
      setBusy(null);
    }
  }, [api, onSignedOutEverywhere]);

  return { state, busy, error, signOutOne, signOutAll, reload: load };
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');
