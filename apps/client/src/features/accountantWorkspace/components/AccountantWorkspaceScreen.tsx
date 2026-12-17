import { type Href, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { useFlag } from '../../flags/useFlag';
import { useAuth, useI18n } from '../../../providers';
import { SignedInGate } from '../../delegation/components/SignedInGate';
import { useAccountantWorkspaces } from '../hooks/useAccountantWorkspaces';
import { isAccountantTier } from '../model/accountantWorkspace';
import { AccountantWorkspaceView } from './AccountantWorkspaceView';

function Workspaces() {
  const router = useRouter();
  const { errorText } = useI18n();
  const withClients = useFlag('accountant.workspace_clients');
  const season = useMemo(() => new Date().getFullYear(), []);
  const w = useAccountantWorkspaces(season, withClients);
  return (
    <AccountantWorkspaceView
      list={w.list}
      selected={w.selected}
      slots={w.slots}
      clients={withClients ? w.clients : null}
      season={season}
      switching={w.switching}
      error={w.errorCode ? errorText(w.errorCode) : undefined}
      onSelect={w.select}
      onWork={(id) => void w.startWorking(id)}
      onRetryList={w.reloadList}
      onRetryClients={() => void w.reloadClients()}
      onBack={() => router.replace('/' as Href)}
    />
  );
}

/** Personal accounts never see the area: they go back to the start. */
function TierGate() {
  const { state } = useAuth();
  const router = useRouter();
  const allowed = state.status === 'signedIn' && isAccountantTier(state.me.tier);
  useEffect(() => {
    if (state.status === 'signedIn' && !allowed) router.replace('/' as Href);
  }, [state.status, allowed, router]);
  return allowed ? <Workspaces /> : null;
}

/** The accountant workspace area (AC11, `/accountant/workspaces`): signed in, accountant tier. */
export function AccountantWorkspaceScreen() {
  return (
    <SignedInGate>
      <TierGate />
    </SignedInGate>
  );
}
