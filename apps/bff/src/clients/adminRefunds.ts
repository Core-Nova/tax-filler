import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** One page of a staff list: the opaque `cursor` of the previous page and the page size (1 to 100). */
export interface RefundPageQuery {
  cursor?: string | undefined;
  limit?: number | undefined;
}

/**
 * billing-service's staff routes on paid-plan refunds (V37, V40), called with the signed-in admin's own token: the
 * refunds still waiting, one account's purchases, and recording a refund paid with its payment reference.
 */
export interface AdminRefundsClient {
  waiting(token: string, query: RefundPageQuery): Promise<UpstreamResponse>;
  ofAccount(token: string, accountId: string, query: RefundPageQuery): Promise<UpstreamResponse>;
  recordPaid(
    token: string,
    accountId: string,
    purchaseId: string,
    reference: string,
  ): Promise<UpstreamResponse>;
}

const part = (value: string) => encodeURIComponent(value);

function suffix(query: RefundPageQuery): string {
  const search = new URLSearchParams();
  if (query.cursor) search.set('cursor', query.cursor);
  if (query.limit !== undefined) search.set('limit', String(query.limit));
  return search.size > 0 ? `?${search.toString()}` : '';
}

export class HttpAdminRefundsClient implements AdminRefundsClient {
  constructor(private readonly billingUrl: string) {}

  waiting(token: string, query: RefundPageQuery) {
    return this.call(token, 'GET', `/v1/admin/plan-refunds${suffix(query)}`);
  }

  ofAccount(token: string, accountId: string, query: RefundPageQuery) {
    return this.call(
      token,
      'GET',
      `/v1/admin/accounts/${part(accountId)}/plan-purchases${suffix(query)}`,
    );
  }

  recordPaid(token: string, accountId: string, purchaseId: string, reference: string) {
    return this.call(
      token,
      'POST',
      `/v1/admin/accounts/${part(accountId)}/plan-purchases/${part(purchaseId)}/refund-payment`,
      { reference },
    );
  }

  private call(token: string, method: string, path: string, body?: unknown) {
    return callJson({
      baseUrl: this.billingUrl,
      token,
      method,
      path,
      ...(body !== undefined ? { body } : {}),
    });
  }
}
