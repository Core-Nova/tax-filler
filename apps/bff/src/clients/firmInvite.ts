import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** identity-service call to join a firm with an invitation code (AX04), made with the caller's own token. */
export interface IdentityFirmInviteClient {
  accept(token: string, code: string): Promise<UpstreamResponse>;
}

export class HttpIdentityFirmInviteClient implements IdentityFirmInviteClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  accept(token: string, code: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: '/v1/invites/accept',
      body: { code },
      timeoutMs: this.timeoutMs,
    });
  }
}
