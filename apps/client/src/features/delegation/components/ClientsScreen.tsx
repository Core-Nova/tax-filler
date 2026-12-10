import { type Href, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { useI18n } from '../../../providers';
import { useClients } from '../hooks/useClients';
import { ClientsView } from './ClientsView';
import { SignedInGate } from './SignedInGate';

function SignedInClients() {
  const router = useRouter();
  const { errorText } = useI18n();
  const { state, reload, open, opening, errorCode } = useClients();
  const now = useMemo(() => new Date(), []);
  return (
    <ClientsView
      state={state}
      opening={opening}
      error={errorCode ? errorText(errorCode) : undefined}
      now={now}
      onOpen={(grantId) => void open(grantId)}
      onRetry={reload}
      onBack={() => router.replace('/' as Href)}
    />
  );
}

/** The accountant's client list and work queue (N10). */
export function ClientsScreen() {
  return (
    <SignedInGate>
      <SignedInClients />
    </SignedInGate>
  );
}
