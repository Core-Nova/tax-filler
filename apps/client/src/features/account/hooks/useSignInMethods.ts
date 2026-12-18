import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { goTo } from '../api/navigate';
import { signInMethodsQuery } from '../api/accountQueries';
import { type SignInView, signInView } from '../model/signIn';
import { REAUTHENTICATION_REQUIRED, useReauthentication } from './useReauthentication';

export type SignInState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; view: SignInView };

/** `confirming`: the person has asked to unlink and has not yet said yes. */
export type UnlinkStep = 'idle' | 'confirming' | 'working';

/**
 * The sign-in methods of the account, "Link Google" and "Unlink Google" (two steps). Errors are codes for `errorText`. Both
 * changes need a recent sign-in (G17): when identity asks for one, the password prompt opens and the change runs again after it.
 */
export function useSignInMethods(enabled: boolean) {
  const { api } = useAuth();
  const query = useQuery({ ...signInMethodsQuery(api), enabled });
  const [step, setStep] = useState<UnlinkStep>('idle');
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string>();
  const reauth = useReauthentication();

  const view = useMemo(() => (query.data ? signInView(query.data) : undefined), [query.data]);
  const load = useCallback(() => void (enabled && query.refetch()), [enabled, query.refetch]);
  const state: SignInState = !enabled
    ? { status: 'hidden' }
    : view
      ? { status: 'ready', view }
      : query.isError
        ? { status: hasStatus(query.error, 404) ? 'hidden' : 'error' }
        : { status: 'loading' };

  const unlinkCall = useApiMutation({
    mutationFn: () => api.unlinkGoogle(),
    invalidates: [queryKeys.account.signInMethods()],
  });

  const link = useCallback(async (): Promise<void> => {
    setLinking(true);
    setError(undefined);
    try {
      const start = await api.startGoogleLink();
      goTo(start.url); // the page is left; the busy state stays until it is gone
    } catch (e) {
      setLinking(false);
      if (errorCodeOf(e) === REAUTHENTICATION_REQUIRED) return reauth.ask(link);
      setError(errorCodeOf(e));
    }
  }, [api, reauth.ask]);

  const unlink = useCallback(async (): Promise<void> => {
    setStep('working');
    setError(undefined);
    try {
      await unlinkCall.mutateAsync();
      setStep('idle');
    } catch (e) {
      if (errorCodeOf(e) === REAUTHENTICATION_REQUIRED) {
        setStep('confirming');
        return reauth.ask(unlink);
      }
      setError(errorCodeOf(e));
      setStep('idle');
      // not linked any more (another device): the list is stale
      if (hasStatus(e, 404)) load();
    }
  }, [unlinkCall, load, reauth.ask]);

  const ask = useCallback(() => {
    setError(undefined);
    setStep('confirming');
  }, []);
  const cancel = useCallback(() => {
    reauth.cancel();
    setStep('idle');
  }, [reauth.cancel]);

  return { state, step, linking, error, reauth, link, ask, cancel, unlink, reload: load };
}
