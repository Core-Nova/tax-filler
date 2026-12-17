import { type Href, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { useFlag } from '../../flags/useFlag';
import { useAuth, useI18n } from '../../../providers';
import { SignedInGate } from '../../delegation/components/SignedInGate';
import { useAccountantWorkspaces } from '../hooks/useAccountantWorkspaces';
import { useManagedClients } from '../hooks/useManagedClients';
import { canManageClients, isAccountantTier } from '../model/accountantWorkspace';
import { AccountantWorkspaceView } from './AccountantWorkspaceView';

function Workspaces() {
  const router = useRouter();
  const { errorText } = useI18n();
  const withClients = useFlag('accountant.workspace_clients');
  const season = useMemo(() => new Date().getFullYear(), []);
  const w = useAccountantWorkspaces(season);
  const m = useManagedClients(w.selected, withClients);
  const chosen =
    w.list.status === 'ready' ? w.list.items.find((x) => x.id === w.selected) : undefined;
  const code = w.errorCode ?? m.errorCode;
  const clients = withClients
    ? {
        state: m.state,
        canManage: canManageClients(chosen),
        busy: m.busy,
        switching: w.switching,
        error: code ? errorText(code) : undefined,
        onWork: (id: string) => void w.startWorking(id),
        onRetry: m.reload,
        onAdd: m.add,
        onArchive: (id: string, archived: boolean) => void m.setArchived(id, archived),
        onInvite: m.invite,
      }
    : null;
  return (
    <AccountantWorkspaceView
      list={w.list}
      selected={w.selected}
      slots={w.slots}
      clients={clients}
      season={season}
      onSelect={w.select}
      onRetryList={w.reloadList}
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
