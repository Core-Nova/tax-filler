import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** Staff decisions on accountant profiles (N01). */
export type AccountantDecision = 'approve' | 'reject' | 'suspend';

/** identity-service's accountant profile API (N01): the person's own profile and the staff queue. */
export interface AccountantClient {
  /** `GET /v1/users/me/accountant-profile` with the person's own token. */
  myProfile(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/accountant-profile`. */
  submitProfile(token: string, body: unknown): Promise<UpstreamResponse>;
  /** `GET /v1/admin/accountants?status=` with the staff member's token. */
  queue(token: string, status: string | undefined): Promise<UpstreamResponse>;
  /** `POST /v1/admin/accountants/{userId}/{decision}` (`reason` for reject and suspend). */
  decide(
    token: string,
    userId: string,
    decision: AccountantDecision,
    reason: string | undefined,
  ): Promise<UpstreamResponse>;
}

export class HttpAccountantClient implements AccountantClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  myProfile(token: string) {
    return this.call(token, 'GET', '/v1/users/me/accountant-profile');
  }
  submitProfile(token: string, body: unknown) {
    return this.call(token, 'POST', '/v1/users/me/accountant-profile', body);
  }
  queue(token: string, status: string | undefined) {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.call(token, 'GET', `/v1/admin/accountants${query}`);
  }
  decide(token: string, userId: string, decision: AccountantDecision, reason: string | undefined) {
    const path = `/v1/admin/accountants/${encodeURIComponent(userId)}/${decision}`;
    return this.call(token, 'POST', path, reason === undefined ? {} : { reason });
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
