import { useRouter } from 'expo-router';
import { useDelegationManager } from '../hooks/useDelegationManager';
import { DelegationsView } from './DelegationsView';
import { SignedInGate } from './SignedInGate';

function SignedInDelegations() {
  const router = useRouter();
  const manager = useDelegationManager();
  return <DelegationsView manager={manager} onBack={() => router.replace('/')} />;
}

/** The taxpayer's "accountant access" screen (N09), opened from the home screen. */
export function DelegationsScreen() {
  return (
    <SignedInGate>
      <SignedInDelegations />
    </SignedInGate>
  );
}
