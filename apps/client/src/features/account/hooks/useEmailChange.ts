import { useCallback, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { confirmEmailChange, requestEmailChange } from '../api/accountChanges';
import { REAUTHENTICATION_REQUIRED, useReauthentication } from './useReauthentication';

export interface EmailChangeState {
  open: boolean;
  /** The new address as typed. */
  value: string;
  busy: boolean;
  /** A code for `errorText` (`same_email`, `too_many_requests`, ...). */
  error: string | undefined;
  /** After a request: until when the link works (ISO time). */
  sentUntil: string | undefined;
}

/** The confirmation from the link in the e-mail: running, done (with how many devices were signed out) or refused. */
export type EmailConfirmState =
  | { status: 'idle' }
  | { status: 'working' }
  | { status: 'done'; ended: number }
  | { status: 'failed'; error: string };

const CLOSED: EmailChangeState = {
  open: false,
  value: '',
  busy: false,
  error: undefined,
  sentUntil: undefined,
};

/**
 * "Change e-mail" (G17a): asks for a link to the new address (with the password prompt when identity wants a recent
 * sign-in) and confirms the change when the person comes back through that link signed in. Nothing changes before that.
 */
export function useEmailChange() {
  const { api, reload } = useAuth();
  const [state, setState] = useState<EmailChangeState>(CLOSED);
  const [confirmation, setConfirmation] = useState<EmailConfirmState>({ status: 'idle' });
  const reauth = useReauthentication();
  const ask = useApiMutation({ mutationFn: (email: string) => requestEmailChange(api, email) });
  const confirmCall = useApiMutation({
    mutationFn: (token: string) => confirmEmailChange(api, token),
    invalidates: [queryKeys.account.sessions()],
  });

  const confirmMutate = confirmCall.mutateAsync;
  const open = useCallback(() => setState({ ...CLOSED, open: true }), []);
  const setValue = useCallback(
    (value: string) => setState((s) => ({ ...s, value, error: undefined })),
    [],
  );
  const close = useCallback(() => {
    reauth.cancel();
    setState(CLOSED);
  }, [reauth.cancel]);

  const submit = useCallback(async (): Promise<void> => {
    const email = state.value.trim();
    if (!email) return;
    setState((s) => ({ ...s, busy: true, error: undefined }));
    try {
      const sent = await ask.mutateAsync(email);
      setState({ ...CLOSED, sentUntil: sent.expiresAt });
    } catch (e) {
      const code = errorCodeOf(e);
      setState((s) => ({
        ...s,
        busy: false,
        error: code === REAUTHENTICATION_REQUIRED ? undefined : code,
      }));
      if (code === REAUTHENTICATION_REQUIRED) reauth.ask(submit);
    }
  }, [state.value, ask, reauth.ask]);

  /** The token from `?emailChange=`; the signed-in state is read again so the new address shows. */
  const confirmLink = useCallback(
    async (token: string): Promise<void> => {
      setConfirmation({ status: 'working' });
      try {
        const result = await confirmMutate(token);
        setConfirmation({ status: 'done', ended: result.ended });
        await reload().catch(() => undefined);
      } catch (e) {
        setConfirmation({ status: 'failed', error: errorCodeOf(e) });
      }
    },
    [confirmMutate, reload],
  );
  const dismissConfirmation = useCallback(() => setConfirmation({ status: 'idle' }), []);

  return {
    state,
    reauth,
    confirmation,
    open,
    setValue,
    close,
    submit,
    confirmLink,
    dismissConfirmation,
  };
}
