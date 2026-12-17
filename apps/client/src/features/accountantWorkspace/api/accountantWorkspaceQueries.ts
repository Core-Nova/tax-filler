import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { apiGet, apiRequest } from '../../../api/typed';
import type { Requester } from '../../../api/typed';
import type { ManagedClient, NewManagedClient } from '../model/accountantWorkspace';

/** `GET /api/v1/workspaces/{id}/clients`: the managed clients of a workspace (AC06); read fresh, colleagues change it. */
export const managedClientsQuery = (api: Requester, workspaceId: string) =>
  queryOptions({
    queryKey: queryKeys.accountantWorkspace.clients(workspaceId),
    queryFn: async (): Promise<ManagedClient[]> =>
      (await apiGet(api, '/api/v1/workspaces/{id}/clients', { params: { id: workspaceId } })).items,
    staleTime: STALE_MS.live,
  });

/** Adds a managed client (a label and, optionally, the contact address for the claim link). */
export function createManagedClient(
  api: Requester,
  workspaceId: string,
  client: NewManagedClient,
): Promise<ManagedClient> {
  const body = client.email ? client : { displayName: client.displayName };
  return apiRequest(api, 'post', '/api/v1/workspaces/{id}/clients', {
    params: { id: workspaceId },
    body,
  });
}

/** Archives a client, or brings an archived one back. */
export function setClientArchived(
  api: Requester,
  workspaceId: string,
  taxpayerId: string,
  archived: boolean,
): Promise<ManagedClient> {
  const params = { id: workspaceId, taxpayerId };
  return archived
    ? apiRequest(api, 'post', '/api/v1/workspaces/{id}/clients/{taxpayerId}/archive', { params })
    : apiRequest(api, 'post', '/api/v1/workspaces/{id}/clients/{taxpayerId}/unarchive', { params });
}

/** Mails the client a single-use link to claim their data with their own account (AC06). */
export function inviteManagedClient(
  api: Requester,
  workspaceId: string,
  taxpayerId: string,
  email: string,
): Promise<ManagedClient> {
  return apiRequest(api, 'post', '/api/v1/workspaces/{id}/clients/{taxpayerId}/invite', {
    params: { id: workspaceId, taxpayerId },
    body: { email },
  });
}
