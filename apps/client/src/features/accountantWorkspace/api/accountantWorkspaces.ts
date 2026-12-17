import type { Api } from '../../../api/client';
import type { AccountantWorkspace, WorkspaceSlots } from '../model/accountantWorkspace';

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

/** Starts acting for a managed client; `me.acting` (kind `custody`) shows afterwards. */
export function switchToClient(api: Api, id: string, taxpayerId: string): Promise<unknown> {
  return api.request('POST', `${base(id)}/clients/${encodeURIComponent(taxpayerId)}/switch`);
}

/** Leaves whatever the accountant acts under and returns to their own workspace (204, also when not acting). */
export function switchBack(api: Api): Promise<void> {
  return api.request('POST', '/api/v1/workspaces/switch-back');
}
