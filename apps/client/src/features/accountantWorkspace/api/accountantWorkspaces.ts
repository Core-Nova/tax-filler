import { ApiError, type Api } from '../../../api/client';
import type {
  AccountantWorkspace,
  ManagedClient,
  WorkspaceSlots,
} from '../model/accountantWorkspace';

const base = (id: string) => `/api/v1/workspaces/${encodeURIComponent(id)}`;

/** The accountant's workspaces, own first (identity AC03 through the BFF). */
export async function fetchAccountantWorkspaces(api: Api): Promise<AccountantWorkspace[]> {
  const res = await api.request<{ items: AccountantWorkspace[] }>('GET', '/api/v1/workspaces');
  return res.items;
}

/** "Used of limit" of a workspace for a season. */
export function fetchSlots(api: Api, id: string, season: number): Promise<WorkspaceSlots> {
  return api.request('GET', `${base(id)}/slots?season=${encodeURIComponent(String(season))}`);
}

export type ClientsOutcome =
  { kind: 'ready'; clients: ManagedClient[] } | { kind: 'soon' } | { kind: 'error'; code: string };

/**
 * The managed clients. 501 `not_implemented` (until AC06) and 404 (the BFF flag is off) are "coming soon", never an
 * error; anything else is a failure to show with "try again".
 */
export async function fetchManagedClients(api: Api, id: string): Promise<ClientsOutcome> {
  try {
    const res = await api.request<{ items: ManagedClient[] }>('GET', `${base(id)}/clients`);
    return { kind: 'ready', clients: res.items };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 501 || e.status === 404)) return { kind: 'soon' };
    return { kind: 'error', code: e instanceof ApiError ? e.code : 'generic' };
  }
}

/** Starts acting for a managed client; `me.acting` (kind `custody`) shows afterwards. */
export function switchToClient(api: Api, id: string, taxpayerId: string): Promise<unknown> {
  return api.request('POST', `${base(id)}/clients/${encodeURIComponent(taxpayerId)}/switch`);
}

/** Leaves whatever the accountant acts under and returns to their own workspace (204, also when not acting). */
export function switchBack(api: Api): Promise<void> {
  return api.request('POST', '/api/v1/workspaces/switch-back');
}
