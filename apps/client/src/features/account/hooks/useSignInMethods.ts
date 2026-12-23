import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { createGoogleStep, type GoogleStep, type GoogleStepOutcome } from '../api/googleStep';
import { signInMethodsQuery } from '../api/accountQueries';
import { type GoogleNotice, noticeOf, type SignInView, signInView } from '../model/signIn';
import { REAUTHENTICATION_REQUIRED, useReauthentication } from './useReauthentication';

export type SignInState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; view: SignInView };

const defaultStep = createGoogleStep();
const ignoreNotice = (): void => undefined;

/** What the phone's way back from a link means: identity's notice, `google_failed` for one that does not count. */
function linkResult(outcome: GoogleStepOutcome): GoogleNotice | undefined {
  if (outcome.kind === 'closed' || outcome.kind === 'left') return undefined;
  if (outcome.kind === 'foreign') return 'google_failed';
  return noticeOf(outcome.value) ?? 'google_failed';
}

/** `confirming`: the person has asked to unlink and has not yet said yes. */
export type UnlinkStep = 'idle' | 'confirming' | 'working';

/**
 * The sign-in methods of the account, "Link Google" and "Unlink Google" (two steps). Errors are codes for `errorText`. Both
 * changes need a recent sign-in (G17): when identity asks for one, the password prompt opens and the change runs again after it.
 * Linking leaves the page on the web (the notice comes back through `?google=`); on a phone it runs in the system browser and
 * [onNotice] gets the result.
 */
export function useSignInMethods(
  enabled: boolean,
  onNotice: (notice: GoogleNotice) => void = ignoreNotice,
  google: GoogleStep = defaultStep,
) {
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
    let outcome: GoogleStepOutcome;
    try {
      const target = google.target();
      const start = await api.startGoogleLink(target);
      outcome = await google.open(start.url, target, 'google');
    } catch (e) {
      setLinking(false);
      if (errorCodeOf(e) === REAUTHENTICATION_REQUIRED) return reauth.ask(link);
      setError(errorCodeOf(e));
      return;
    }
    if (outcome.kind === 'left') return; // the page is left; the busy state stays until it is gone
    setLinking(false);
    const notice = linkResult(outcome);
    if (notice) onNotice(notice);
    if (notice === 'linked') load();
  }, [api, google, onNotice, load, reauth.ask]);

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
