import { downstreamFetch } from './downstream.js';
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** identity-service delegation calls (PV10), each with the caller's own token, plus the token exchange. */
export interface IdentityDelegationClient {
  list(token: string): Promise<UpstreamResponse>;
  invite(token: string, body: unknown): Promise<UpstreamResponse>;
  cancelInvitation(token: string, invitationId: string): Promise<UpstreamResponse>;
  accept(token: string, code: string): Promise<UpstreamResponse>;
  revoke(token: string, grantId: string): Promise<UpstreamResponse>;
  /**
   * RFC 8693 token exchange at identity's token endpoint as the BFF's client: the accountant's access token for one
   * that acts under the grant. The answer is the token endpoint's JSON (OAuth error body on refusal).
   */
  exchange(subjectToken: string, grantId: string): Promise<UpstreamResponse>;
}

/**
 * The custodian exchange (AC05) at the same token endpoint: the caller's access token for one acting for a managed
 * taxpayer their workspace holds (`taxpayer_id`, `workspace_id`; no grant). OAuth error body on refusal.
 */
export interface IdentityCustodianClient {
  exchangeCustodian(
    subjectToken: string,
    taxpayerId: string,
    workspaceId: string,
  ): Promise<UpstreamResponse>;
}

export interface ExchangeCredentials {
  clientId: string;
  clientSecret: string;
}

export const TOKEN_EXCHANGE_GRANT = 'urn:ietf:params:oauth:grant-type:token-exchange';
export const ACCESS_TOKEN_TYPE = 'urn:ietf:params:oauth:token-type:access_token';

export class HttpIdentityDelegationClient
  implements IdentityDelegationClient, IdentityCustodianClient
{
  constructor(
    private baseUrl: string,
    private credentials: ExchangeCredentials,
    private timeoutMs = 5000,
  ) {}

  list(token: string) {
    return this.call(token, 'GET', '/v1/delegations');
  }
  invite(token: string, body: unknown) {
    return this.call(token, 'POST', '/v1/delegations/invitations', body);
  }
  cancelInvitation(token: string, invitationId: string) {
    return this.call(
      token,
      'DELETE',
      `/v1/delegations/invitations/${encodeURIComponent(invitationId)}`,
    );
  }
  accept(token: string, code: string) {
    return this.call(token, 'POST', '/v1/delegations/invitations/accept', { code });
  }
  revoke(token: string, grantId: string) {
    return this.call(token, 'DELETE', `/v1/delegations/${encodeURIComponent(grantId)}`);
  }

  exchange(subjectToken: string, grantId: string): Promise<UpstreamResponse> {
    return this.tokenRequest(subjectToken, { delegation_id: grantId });
  }

  exchangeCustodian(
    subjectToken: string,
    taxpayerId: string,
    workspaceId: string,
  ): Promise<UpstreamResponse> {
    return this.tokenRequest(subjectToken, { taxpayer_id: taxpayerId, workspace_id: workspaceId });
  }

  private async tokenRequest(
    subjectToken: string,
    target: Record<string, string>,
  ): Promise<UpstreamResponse> {
    const { clientId, clientSecret } = this.credentials;
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await downstreamFetch(
      new URL('/oauth2/token', this.baseUrl),
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
          authorization: `Basic ${basic}`,
        },
        body: new URLSearchParams({
          grant_type: TOKEN_EXCHANGE_GRANT,
          subject_token: subjectToken,
          subject_token_type: ACCESS_TOKEN_TYPE,
          ...target,
        }).toString(),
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

  private call(token: string, method: string, path: string, body?: unknown) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method,
      path,
      body,
      timeoutMs: this.timeoutMs,
    });
  }
}
