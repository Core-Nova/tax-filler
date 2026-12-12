import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** identity-service calls to join a firm's client portal with an invitation code, made with the caller's own token. */
export interface IdentityPortalInviteClient {
  accept(token: string, code: string): Promise<UpstreamResponse>;
  /** The firms the caller is a member or a portal contact of now. */
  firms(token: string): Promise<UpstreamResponse>;
}

export class HttpIdentityPortalInviteClient implements IdentityPortalInviteClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  accept(token: string, code: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: '/v1/contact-invites/accept',
      body: { code },
      timeoutMs: this.timeoutMs,
    });
  }

  firms(token: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: '/v1/users/me/firms',
      timeoutMs: this.timeoutMs,
    });
  }
}
