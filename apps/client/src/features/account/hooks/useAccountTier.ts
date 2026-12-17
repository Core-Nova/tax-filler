import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { downgradeAccount, fetchAccountTier } from '../api/tier';
import type { AccountTier } from '../model/tier';

export type TierState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; view: AccountTier };

/** The account tier (AC02): load it, and go back to personal after a confirmation. Errors are API codes. */
export function useAccountTier() {
  const { api } = useAuth();
  const [state, setState] = useState<TierState>({ status: 'loading' });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    setState({ status: 'loading' });
    fetchAccountTier(api)
      .then((view) => setState({ status: 'ready', view }))
      .catch(() => setState({ status: 'error' }));
  }, [api]);

  useEffect(load, [load]);

  const ask = useCallback(() => {
    setError(undefined);
    setConfirming(true);
  }, []);
  const cancel = useCallback(() => setConfirming(false), []);

  const downgrade = useCallback(async () => {
    setBusy(true);
    setError(undefined);
    try {
      const view = await downgradeAccount(api);
      setState({ status: 'ready', view });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'generic');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }, [api]);

  return { state, confirming, busy, done, error, ask, cancel, downgrade, reload: load };
}
