import type { PlanPurchaseInput, PlanWithdrawalInput } from '../models/plans.js';
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** billing-service's plans on offer (V31), paid plans, their checkout (V31) and withdrawal (V14), called with the caller's own token. */
export interface PlansClient {
  offers(token: string): Promise<UpstreamResponse>;
  list(token: string): Promise<UpstreamResponse>;
  purchase(
    token: string,
    body: PlanPurchaseInput,
    idempotencyKey: string | undefined,
  ): Promise<UpstreamResponse>;
  withdraw(token: string, id: string, body: PlanWithdrawalInput): Promise<UpstreamResponse>;
  /** V31: the payment provider's page for the purchase's price. */
  checkout(token: string, id: string): Promise<UpstreamResponse>;
}

export class HttpPlansClient implements PlansClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  offers(token: string) {
    return this.call(token, 'GET', '/v1/plans');
  }

  list(token: string) {
    return this.call(token, 'GET', '/v1/plan-purchases');
  }

  purchase(token: string, body: PlanPurchaseInput, idempotencyKey: string | undefined) {
    return this.call(
      token,
      'POST',
      '/v1/plan-purchases',
      body,
      idempotencyKey ? { 'idempotency-key': idempotencyKey } : undefined,
    );
  }

  withdraw(token: string, id: string, body: PlanWithdrawalInput) {
    return this.call(
      token,
      'POST',
      `/v1/plan-purchases/${encodeURIComponent(id)}/withdrawal`,
      body,
    );
  }

  checkout(token: string, id: string) {
    return this.call(token, 'POST', `/v1/plan-purchases/${encodeURIComponent(id)}/checkout`, {});
  }

  private call(
    token: string,
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method,
      path,
      timeoutMs: this.timeoutMs,
      ...(body !== undefined ? { body } : {}),
      ...(headers ? { headers } : {}),
    });
  }
}
