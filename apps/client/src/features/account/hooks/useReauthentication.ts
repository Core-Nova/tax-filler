import { useCallback, useRef, useState } from 'react';
import { errorCodeOf } from '../../../api/query/apiError';
import { useAuth } from '../../../providers';

/** The code identity answers when a change needs a recent sign-in of this session (G17). */
export const REAUTHENTICATION_REQUIRED = 'reauthentication_required';

export interface ReauthState {
  /** The prompt is open: a change waits for the password typed again. */
  open: boolean;
  password: string;
  busy: boolean;
  /** A code for `errorText` (`wrong_password`, `too_many_attempts`, ...). */
  error: string | undefined;
}

/**
 * "Type your password again" (G17). A change refused with `reauthentication_required` is kept and the prompt opens; the
 * password goes to the BFF (identity checks it), the change is tried once more, and the password is forgotten either way.
 */
export function useReauthentication() {
  const { api } = useAuth();
  const [state, setState] = useState<ReauthState>({
    open: false,
    password: '',
    busy: false,
    error: undefined,
  });
  const waiting = useRef<(() => Promise<void>) | null>(null);

  /** Opens the prompt for [retry]; it runs after the password is confirmed. */
  const ask = useCallback((retry: () => Promise<void>) => {
    waiting.current = retry;
    setState({ open: true, password: '', busy: false, error: undefined });
  }, []);

  const setPassword = useCallback(
    (password: string) => setState((s) => ({ ...s, password, error: undefined })),
    [],
  );

  const cancel = useCallback(() => {
    waiting.current = null;
    setState({ open: false, password: '', busy: false, error: undefined });
  }, []);

  const confirm = useCallback(async () => {
    const retry = waiting.current;
    if (!retry || !state.password) return;
    setState((s) => ({ ...s, busy: true, error: undefined }));
    try {
      await api.reauthenticate(state.password);
    } catch (e) {
      setState((s) => ({ ...s, password: '', busy: false, error: errorCodeOf(e) }));
      return;
    }
    waiting.current = null;
    setState({ open: false, password: '', busy: false, error: undefined });
    await retry();
  }, [api, state.password]);

  return { state, ask, setPassword, cancel, confirm };
}
