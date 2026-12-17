import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { goTo } from '../api/navigate';
import { signInMethodsQuery } from '../api/accountQueries';
import { type SignInView, signInView } from '../model/signIn';

export type SignInState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; view: SignInView };

/** `confirming`: the person has asked to unlink and has not yet said yes. */
export type UnlinkStep = 'idle' | 'confirming' | 'working';

/** The sign-in methods of the account, "Link Google" and "Unlink Google" (two steps). Errors are codes for `errorText`. */
export function useSignInMethods(enabled: boolean) {
  const { api } = useAuth();
  const query = useQuery({ ...signInMethodsQuery(api), enabled });
  const [step, setStep] = useState<UnlinkStep>('idle');
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string>();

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

  const link = useCallback(async () => {
    setLinking(true);
    setError(undefined);
    try {
      const start = await api.startGoogleLink();
      goTo(start.url); // the page is left; the busy state stays until it is gone
    } catch (e) {
      setError(errorCodeOf(e));
      setLinking(false);
    }
  }, [api]);

  const unlink = useCallback(async () => {
    setStep('working');
    setError(undefined);
    try {
      await unlinkCall.mutateAsync();
      setStep('idle');
    } catch (e) {
      setError(errorCodeOf(e));
      setStep('idle');
      // not linked any more (another device): the list is stale
      if (hasStatus(e, 404)) load();
    }
  }, [unlinkCall, load]);

  const ask = useCallback(() => {
    setError(undefined);
    setStep('confirming');
  }, []);
  const cancel = useCallback(() => setStep('idle'), []);

  return { state, step, linking, error, link, ask, cancel, unlink, reload: load };
}
