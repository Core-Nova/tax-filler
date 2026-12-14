import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { goTo } from '../api/navigate';
import { type SignInView, signInView } from '../model/signIn';

export type SignInState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; view: SignInView };

/** `confirming`: the person has asked to unlink and has not yet said yes. */
export type UnlinkStep = 'idle' | 'confirming' | 'working';

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/** The sign-in methods of the account, "Link Google" and "Unlink Google" (two steps). Errors are codes for `errorText`. */
export function useSignInMethods(enabled: boolean) {
  const { api } = useAuth();
  const [state, setState] = useState<SignInState>({ status: enabled ? 'loading' : 'hidden' });
  const [step, setStep] = useState<UnlinkStep>('idle');
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    if (!enabled) return;
    api
      .signInMethods()
      .then((list) => setState({ status: 'ready', view: signInView(list) }))
      .catch((e) =>
        setState(
          e instanceof ApiError && e.status === 404 ? { status: 'hidden' } : { status: 'error' },
        ),
      );
  }, [api, enabled]);

  useEffect(load, [load]);

  const link = useCallback(async () => {
    setLinking(true);
    setError(undefined);
    try {
      const start = await api.startGoogleLink();
      goTo(start.url); // the page is left; the busy state stays until it is gone
    } catch (e) {
      setError(codeOf(e));
      setLinking(false);
    }
  }, [api]);

  const unlink = useCallback(async () => {
    setStep('working');
    setError(undefined);
    try {
      await api.unlinkGoogle();
      setStep('idle');
      load();
    } catch (e) {
      setError(codeOf(e));
      setStep('idle');
      // not linked any more (another device): the list is stale
      if (e instanceof ApiError && e.status === 404) load();
    }
  }, [api, load]);

  const ask = useCallback(() => {
    setError(undefined);
    setStep('confirming');
  }, []);
  const cancel = useCallback(() => setStep('idle'), []);

  return { state, step, linking, error, link, ask, cancel, unlink, reload: load };
}
