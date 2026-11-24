import { useCallback, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../providers';

export type DeletionStep = 'closed' | 'asking' | 'deleting';

/** Deleting the account: ask for the password, send it, and when the account is gone sign out locally. */
export function useAccountDeletion(onDeleted: () => void) {
  const { api, signOut } = useAuth();
  const [step, setStep] = useState<DeletionStep>('closed');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();

  const open = useCallback(() => setStep('asking'), []);
  const cancel = useCallback(() => {
    setStep('closed');
    setPassword('');
    setError(undefined);
  }, []);

  const confirm = useCallback(async () => {
    if (!password || step === 'deleting') return;
    setStep('deleting');
    setError(undefined);
    try {
      await api.deleteAccount(password);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'generic');
      setStep('asking');
      return;
    }
    setPassword('');
    // go to the "deleted" screen first: signing out unmounts the account screen and the signed-out app
    // would otherwise land on the welcome page before this navigation runs
    onDeleted();
    // the BFF has already ended the session; this clears the offline answer queue and the signed-in state
    await signOut().catch(() => undefined);
  }, [api, onDeleted, password, signOut, step]);

  return { step, password, setPassword, error, open, cancel, confirm };
}
