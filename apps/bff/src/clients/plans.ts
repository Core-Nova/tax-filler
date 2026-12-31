import type { PlanLanguage, PlanPurchaseInput, PlanWithdrawalInput } from '../models/plans.js';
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
  /** V42: the plan's own terms at the version sold now. */
  terms(
    token: string,
    key: string,
    version: string,
    language: PlanLanguage,
  ): Promise<UpstreamResponse>;
  /** V42: the confirmation of the contract as stored when it was made. */
  confirmation(token: string, id: string, language: PlanLanguage): Promise<UpstreamResponse>;
  /** V42: ends the contract. */
  end(token: string, id: string): Promise<UpstreamResponse>;
  /** V42: what still runs or is owed before the account is deleted. */
  closingCheck(token: string): Promise<UpstreamResponse>;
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

  terms(token: string, key: string, version: string, language: PlanLanguage) {
    const path = `/v1/plans/${encodeURIComponent(key)}/terms/${encodeURIComponent(version)}`;
    return this.call(token, 'GET', `${path}?language=${language}`);
  }

  confirmation(token: string, id: string, language: PlanLanguage) {
    const path = `/v1/plan-purchases/${encodeURIComponent(id)}/confirmation`;
    return this.call(token, 'GET', `${path}?language=${language}`);
  }

  end(token: string, id: string) {
    return this.call(token, 'POST', `/v1/plan-purchases/${encodeURIComponent(id)}/termination`);
  }

  closingCheck(token: string) {
    return this.call(token, 'GET', '/v1/plan-purchases/closing-check');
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
