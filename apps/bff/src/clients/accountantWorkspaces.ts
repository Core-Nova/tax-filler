import type { UpstreamResponse } from '../upstream.js';
import { downstreamFetch } from './downstream.js';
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

/** What identity stores for a new managed client (AC06): the label and, optionally, the contact address. */
export interface ManagedClientInput {
  displayName: string;
  email?: string | undefined;
}

/** The claim of a managed taxpayer by its person (AC06): the mailed code, the address and the new password. */
export interface ClientClaimInput {
  code: string;
  email: string;
  password: string;
  acceptTerms: boolean;
  channel: 'web' | 'app';
}

/** identity-service's managed clients of a workspace (AC06), with the caller's own token; the claim is public. */
export interface IdentityManagedClientsClient {
  list(token: string, workspaceId: string): Promise<UpstreamResponse>;
  create(token: string, workspaceId: string, body: ManagedClientInput): Promise<UpstreamResponse>;
  /** `archive` or `unarchive`. */
  setArchived(
    token: string,
    workspaceId: string,
    taxpayerId: string,
    archived: boolean,
  ): Promise<UpstreamResponse>;
  invite(
    token: string,
    workspaceId: string,
    taxpayerId: string,
    email: string,
  ): Promise<UpstreamResponse>;
  /** `POST /v1/client-claims/accept`: public, no token. */
  claim(input: ClientClaimInput): Promise<UpstreamResponse>;
}

export class HttpIdentityManagedClientsClient implements IdentityManagedClientsClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  private clientsPath(workspaceId: string, rest = '') {
    return `/v1/workspaces/${encodeURIComponent(workspaceId)}/clients${rest}`;
  }

  list(token: string, workspaceId: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: this.clientsPath(workspaceId),
      timeoutMs: this.timeoutMs,
    });
  }

  create(token: string, workspaceId: string, body: ManagedClientInput) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: this.clientsPath(workspaceId),
      body,
      timeoutMs: this.timeoutMs,
    });
  }

  setArchived(token: string, workspaceId: string, taxpayerId: string, archived: boolean) {
    const action = archived ? 'archive' : 'unarchive';
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: this.clientsPath(workspaceId, `/${encodeURIComponent(taxpayerId)}/${action}`),
      timeoutMs: this.timeoutMs,
    });
  }

  invite(token: string, workspaceId: string, taxpayerId: string, email: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: this.clientsPath(workspaceId, `/${encodeURIComponent(taxpayerId)}/invite`),
      body: { email },
      timeoutMs: this.timeoutMs,
    });
  }

  async claim(input: ClientClaimInput): Promise<UpstreamResponse> {
    const res = await downstreamFetch(
      new URL('/v1/client-claims/accept', this.baseUrl),
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(input),
      },
      { timeoutMs: this.timeoutMs },
    );
    const text = await res.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    return { status: res.status, body };
  }
}
