import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** Staff decisions on accountant profiles (N01). */
export type AccountantDecision = 'approve' | 'reject' | 'suspend';

/** identity-service's accountant profile API (N01): the person's own profile, the account tier (AC02) and the staff queue. */
export interface AccountantClient {
  /** `GET /v1/users/me/accountant-profile` with the person's own token. */
  myProfile(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/accountant-profile`. */
  submitProfile(token: string, body: unknown): Promise<UpstreamResponse>;
  /** `GET /v1/users/me/accountant-profile/acceptances` (V46). */
  myAcceptances(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/accountant-profile/acceptances`. */
  accept(token: string, body: unknown): Promise<UpstreamResponse>;
  /** `GET /v1/users/me/tier` (AC02): the account tier and the upgrade request. */
  myTier(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/tier/upgrade`: the upgrade request (an accountant profile). */
  upgradeTier(token: string, body: unknown): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/tier/downgrade`: back to a personal account. */
  downgradeTier(token: string): Promise<UpstreamResponse>;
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
  myAcceptances(token: string) {
    return this.call(token, 'GET', '/v1/users/me/accountant-profile/acceptances');
  }
  accept(token: string, body: unknown) {
    return this.call(token, 'POST', '/v1/users/me/accountant-profile/acceptances', body);
  }
  myTier(token: string) {
    return this.call(token, 'GET', '/v1/users/me/tier');
  }
  upgradeTier(token: string, body: unknown) {
    return this.call(token, 'POST', '/v1/users/me/tier/upgrade', body);
  }
  downgradeTier(token: string) {
    return this.call(token, 'POST', '/v1/users/me/tier/downgrade');
  }
  queue(token: string, status: string | undefined) {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.call(token, 'GET', `/v1/admin/accountants${query}`);
  }
  decide(token: string, userId: string, decision: AccountantDecision, reason: string | undefined) {
    const path = `/v1/admin/accountants/${encodeURIComponent(userId)}/${decision}`;
    // identity declares a body (`reason`) for reject and suspend only: an approval is sent without one
    return this.call(token, 'POST', path, reason === undefined ? undefined : { reason });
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
