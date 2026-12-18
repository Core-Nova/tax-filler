import { useCallback, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import { changePassword } from '../api/accountChanges';
import { REAUTHENTICATION_REQUIRED, useReauthentication } from './useReauthentication';

export interface PasswordChangeState {
  /** The form is open. */
  open: boolean;
  /** The new password as typed; forgotten when the form closes or the change worked. */
  value: string;
  busy: boolean;
  /** A code for `errorText` (`weak_password`, `no_password`, ...). */
  error: string | undefined;
  /** After a change: how many other devices were signed out. */
  ended: number | undefined;
}

const CLOSED: PasswordChangeState = {
  open: false,
  value: '',
  busy: false,
  error: undefined,
  ended: undefined,
};

/**
 * "Change password" (G17a). The current password is asked only when identity wants a recent sign-in: the change is then
 * kept, the password prompt opens and the change runs again after it. The other devices are signed out; the list reloads.
 */
export function usePasswordChange() {
  const { api } = useAuth();
  const [state, setState] = useState<PasswordChangeState>(CLOSED);
  const reauth = useReauthentication();
  const call = useApiMutation({
    mutationFn: (newPassword: string) => changePassword(api, newPassword),
    invalidates: [queryKeys.account.sessions()],
  });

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
    if (!state.value) return;
    setState((s) => ({ ...s, busy: true, error: undefined }));
    try {
      const result = await call.mutateAsync(state.value);
      setState({ ...CLOSED, ended: result.ended });
    } catch (e) {
      const code = errorCodeOf(e);
      setState((s) => ({
        ...s,
        busy: false,
        error: code === REAUTHENTICATION_REQUIRED ? undefined : code,
      }));
      if (code === REAUTHENTICATION_REQUIRED) reauth.ask(submit);
    }
  }, [state.value, call, reauth.ask]);

  return { state, reauth, open, setValue, close, submit };
}
