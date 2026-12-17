import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** identity-service's workspace directory (AC03), with the caller's own token. */
export interface IdentityWorkspaceDirectoryClient {
  /** `GET /v1/workspaces`: the own workspace, then the firms with an active membership. */
  list(token: string): Promise<UpstreamResponse>;
  /** `GET /v1/workspaces/{id}`: 404 `workspace_not_found` for anyone but a member. */
  get(token: string, workspaceId: string): Promise<UpstreamResponse>;
}

/** The query of billing's slot table: the season (tax year) and optionally one taxpayer. */
export interface SlotQuery {
  season: number;
  taxpayerId?: string | undefined;
}

/** billing-service's client slots (AC08), with the caller's own token. */
export interface BillingSlotsClient {
  /** `GET /v1/workspaces/{id}/slots?season=&taxpayerId=`; 404 while `accountant.slots` is off. */
  slots(token: string, workspaceId: string, query: SlotQuery): Promise<UpstreamResponse>;
}

export class HttpIdentityWorkspaceDirectoryClient implements IdentityWorkspaceDirectoryClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  list(token: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: '/v1/workspaces',
      timeoutMs: this.timeoutMs,
    });
  }

  get(token: string, workspaceId: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: `/v1/workspaces/${encodeURIComponent(workspaceId)}`,
      timeoutMs: this.timeoutMs,
    });
  }
}

export class HttpBillingSlotsClient implements BillingSlotsClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  slots(token: string, workspaceId: string, query: SlotQuery) {
    const params = new URLSearchParams({ season: String(query.season) });
    if (query.taxpayerId) params.set('taxpayerId', query.taxpayerId);
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: `/v1/workspaces/${encodeURIComponent(workspaceId)}/slots?${params.toString()}`,
      timeoutMs: this.timeoutMs,
    });
  }
}
