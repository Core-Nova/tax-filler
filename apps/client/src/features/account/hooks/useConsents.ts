import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import type { ConsentPurpose, Consents } from '../model/consents';

export type ConsentsState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; consents: Consents };

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/**
 * The consents of the account (D15) and the decisions the person can make on them. A 403 (someone acting for the
 * owner) or 404 hides them: consents are the owner's own. Errors are codes for `errorText`.
 */
export function useConsents() {
  const { api } = useAuth();
  const [state, setState] = useState<ConsentsState>({ status: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    api
      .consents()
      .then((consents) => setState({ status: 'ready', consents }))
      .catch((e) =>
        setState(
          e instanceof ApiError && (e.status === 403 || e.status === 404)
            ? { status: 'hidden' }
            : { status: 'error' },
        ),
      );
  }, [api]);

  useEffect(load, [load]);

  const decide = useCallback(
    async (purpose: ConsentPurpose, decision: 'given' | 'withdrawn') => {
      setBusy(purpose.purpose);
      setError(undefined);
      try {
        const version =
          decision === 'given'
            ? purpose.currentVersion
            : (purpose.version ?? purpose.currentVersion);
        const consents = await api.decideConsent({ purpose: purpose.purpose, version, decision });
        setState({ status: 'ready', consents });
      } catch (e) {
        setError(codeOf(e));
        if (e instanceof ApiError && e.status === 409) load();
      } finally {
        setBusy(null);
      }
    },
    [api, load],
  );

  return { state, busy, error, decide, reload: load };
}
