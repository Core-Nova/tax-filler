import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import {
  createManagedClient,
  inviteManagedClient,
  managedClientsQuery,
  setClientArchived,
} from '../api/accountantWorkspaceQueries';
import type { ManagedClient, NewManagedClient } from '../model/accountantWorkspace';

/** `soon`: the BFF or identity has the clients off (404, 501), a calm note rather than an error. */
export type ClientsState =
  | { kind: 'loading' }
  | { kind: 'soon' }
  | { kind: 'error'; code: string }
  | { kind: 'ready'; clients: ManagedClient[] };

/** Which change is running: `new` for the add form, else the client's taxpayer id. */
export type ClientBusy = 'new' | string | null;

interface ArchiveInput {
  taxpayerId: string;
  archived: boolean;
}

interface InviteInput {
  taxpayerId: string;
  email: string;
}

/**
 * The managed clients of the selected workspace (AC06) on TanStack Query: the list, add, archive or bring back, and the
 * claim link. Every change asks the list again. A refused change keeps its `code` for the screen's text.
 */
export function useManagedClients(workspaceId: string | null, enabled: boolean) {
  const { api } = useAuth();
  const id = workspaceId ?? '';
  const query = useQuery({ ...managedClientsQuery(api, id), enabled: enabled && id !== '' });
  const [busy, setBusy] = useState<ClientBusy>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const invalidates = [queryKeys.accountantWorkspace.clients(id)];

  const create = useApiMutation({
    mutationFn: (client: NewManagedClient) => createManagedClient(api, id, client),
    invalidates,
  });
  const archive = useApiMutation({
    mutationFn: ({ taxpayerId, archived }: ArchiveInput) =>
      setClientArchived(api, id, taxpayerId, archived),
    invalidates,
  });
  const invite = useApiMutation({
    mutationFn: ({ taxpayerId, email }: InviteInput) =>
      inviteManagedClient(api, id, taxpayerId, email),
    invalidates,
  });

  const run = useCallback(async (which: ClientBusy, change: () => Promise<unknown>) => {
    setBusy(which);
    setErrorCode(null);
    try {
      await change();
      return true;
    } catch (e) {
      setErrorCode(errorCodeOf(e));
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  let state: ClientsState = { kind: 'loading' };
  if (query.data) state = { kind: 'ready', clients: query.data };
  else if (query.isError && hasStatus(query.error, 404, 501)) state = { kind: 'soon' };
  else if (query.isError) state = { kind: 'error', code: errorCodeOf(query.error) };

  return {
    state,
    busy,
    errorCode,
    reload: () => void query.refetch(),
    add: (client: NewManagedClient) => run('new', () => create.mutateAsync(client)),
    setArchived: (taxpayerId: string, archived: boolean) =>
      run(taxpayerId, () => archive.mutateAsync({ taxpayerId, archived })),
    invite: (taxpayerId: string, email: string) =>
      run(taxpayerId, () => invite.mutateAsync({ taxpayerId, email })),
  };
}
