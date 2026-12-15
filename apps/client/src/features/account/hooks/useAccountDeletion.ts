import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';
import { goTo } from '../api/navigate';
import type { DeletionReturn } from '../model/signIn';

export type DeletionStep = 'closed' | 'asking' | 'deleting';

/** Why the Google confirmation did not count, from identity's way back; shown in the deletion section. */
export type DeletionNotice = Exclude<DeletionReturn, 'reauthenticated'>;

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/**
 * Deleting the account: ask for the password (or, for an account without one, a fresh confirmation with Google that
 * identity records), send it, and when the account is gone sign out locally.
 */
export function useAccountDeletion(onDeleted: () => void) {
  const { api, signOut } = useAuth();
  const [step, setStep] = useState<DeletionStep>('closed');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [googleConfirmed, setGoogleConfirmed] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [notice, setNotice] = useState<DeletionNotice>();

  const open = useCallback(() => setStep('asking'), []);
  const cancel = useCallback(() => {
    setStep('closed');
    setPassword('');
    setError(undefined);
    setGoogleConfirmed(false);
    setNotice(undefined);
  }, []);

  /** Identity's way back after the Google round trip: opens the step, confirmed or with the reason. */
  const returned = useCallback((value: DeletionReturn) => {
    setStep('asking');
    setError(undefined);
    setGoogleConfirmed(value === 'reauthenticated');
    setNotice(value === 'reauthenticated' ? undefined : value);
  }, []);

  /** Sends the browser window to identity's confirmation page (web only; the page is left). */
  const confirmWithGoogle = useCallback(async () => {
    setRedirecting(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const start = await api.startDeletionReauthentication();
      goTo(start.url);
    } catch (e) {
      setError(codeOf(e));
      setRedirecting(false);
    }
  }, [api]);

  const confirm = useCallback(async () => {
    if ((!password && !googleConfirmed) || step === 'deleting') return;
    setStep('deleting');
    setError(undefined);
    try {
      await api.deleteAccount(googleConfirmed ? undefined : password);
    } catch (e) {
      const code = codeOf(e);
      setError(code);
      // the proof is used, run out or from another session: ask for a new confirmation
      if (code === 'reauthentication_required') setGoogleConfirmed(false);
      setStep('asking');
      return;
    }
    setPassword('');
    // go to the "deleted" screen first: signing out unmounts the account screen and the signed-out app
    // would otherwise land on the welcome page before this navigation runs
    onDeleted();
    // the BFF has already ended the session; this clears the offline answer queue and the signed-in state
    await signOut().catch(() => undefined);
  }, [api, googleConfirmed, onDeleted, password, signOut, step]);

  return {
    step,
    password,
    setPassword,
    error,
    googleConfirmed,
    redirecting,
    notice,
    open,
    cancel,
    returned,
    confirmWithGoogle,
    confirm,
  };
}
