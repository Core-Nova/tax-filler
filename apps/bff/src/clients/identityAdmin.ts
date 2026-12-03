import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** Identity's admin API on behalf of the signed-in admin. An interface so tests can fake it. */
export interface IdentityAdminClient {
  findUsers(token: string, email: string): Promise<UpstreamResponse>;
  /** `action` is one of lock, unlock, resend-verification, sign-out-everywhere. */
  userAction(token: string, userId: string, action: string): Promise<UpstreamResponse>;
  setRoles(token: string, userId: string, roles: string[]): Promise<UpstreamResponse>;
  sessions(token: string, userId: string): Promise<UpstreamResponse>;
}

export class HttpIdentityAdminClient implements IdentityAdminClient {
  constructor(private baseUrl: string) {}

  findUsers(token: string, email: string) {
    return this.call(token, 'GET', `/v1/admin/users?email=${encodeURIComponent(email)}`);
  }
  userAction(token: string, userId: string, action: string) {
    return this.call(token, 'POST', `/v1/admin/users/${encodeURIComponent(userId)}/${action}`);
  }
  setRoles(token: string, userId: string, roles: string[]) {
    return this.call(token, 'PUT', `/v1/admin/users/${encodeURIComponent(userId)}/roles`, {
      roles,
    });
  }
  sessions(token: string, userId: string) {
    return this.call(token, 'GET', `/v1/admin/users/${encodeURIComponent(userId)}/sessions`);
  }

  private call(token: string, method: string, path: string, body?: unknown) {
    return callJson({ baseUrl: this.baseUrl, token, method, path, body });
  }
}
