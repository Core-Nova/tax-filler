import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** identity-service calls of the workspace switcher, made with the caller's own token. */
export interface IdentityWorkspaceClient {
  /** Every firm the caller is a member or a portal contact of (`GET /v1/users/me/firms`). */
  firms(token: string): Promise<UpstreamResponse>;
  /** Chooses the active firm (`POST /v1/users/me/active-firm`, 204). */
  switchTo(token: string, firmId: string): Promise<UpstreamResponse>;
}

export class HttpIdentityWorkspaceClient implements IdentityWorkspaceClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  firms(token: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: '/v1/users/me/firms',
      timeoutMs: this.timeoutMs,
    });
  }

  switchTo(token: string, firmId: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: '/v1/users/me/active-firm',
      body: { firmId },
      timeoutMs: this.timeoutMs,
    });
  }
}
