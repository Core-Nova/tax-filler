import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { useFlag } from '../../flags/useFlag';
import { useAuth } from '../../../providers';
import { useAccountantProfile } from '../hooks/useAccountantProfile';
import { AccountantProfileView } from './AccountantProfileView';

/**
 * The route's screen (flag `accountant.network`): signed in and with the flag on, the request form; otherwise back to
 * the account screen. The flag only hides the screen; identity-service decides who is an accountant.
 */
export function AccountantProfileScreen() {
  const { state } = useAuth();
  const router = useRouter();
  const network = useFlag('accountant.network');
  const allowed = state.status === 'signedIn' && network;
  useEffect(() => {
    if (state.status === 'signedOut' || (state.status === 'signedIn' && !network))
      router.replace('/account');
  }, [state.status, network, router]);
  return allowed ? <SignedInAccountantProfile /> : null;
}

function SignedInAccountantProfile() {
  const router = useRouter();
  const profile = useAccountantProfile();
  const back = useCallback(() => router.replace('/account'), [router]);
  return (
    <AccountantProfileView
      state={profile.state}
      name={profile.name}
      number={profile.number}
      fieldErrors={profile.fieldErrors}
      sending={profile.sending}
      error={profile.error}
      terms={profile.terms}
      onName={profile.setName}
      onNumber={profile.setNumber}
      onSend={() => void profile.send()}
      onRetry={profile.reload}
      onBack={back}
    />
  );
}
