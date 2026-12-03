import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** The validated range of `/v1/usage/daily` and `/v1/usage/funnel`. */
export interface UsageRange {
  from: string;
  to: string;
  taxYear?: number | undefined;
}

/** admin-service's usage API on behalf of the signed-in admin. An interface so tests can fake it. */
export interface AdminUsageClient {
  summary(token: string): Promise<UpstreamResponse>;
  daily(token: string, range: UsageRange): Promise<UpstreamResponse>;
  funnel(token: string, range: UsageRange): Promise<UpstreamResponse>;
}

function rangeQuery(range: UsageRange): string {
  const search = new URLSearchParams({ from: range.from, to: range.to });
  if (range.taxYear !== undefined) search.set('taxYear', String(range.taxYear));
  return search.toString();
}

export class HttpAdminUsageClient implements AdminUsageClient {
  constructor(private baseUrl: string) {}

  summary(token: string) {
    return this.call(token, '/v1/usage/summary');
  }
  daily(token: string, range: UsageRange) {
    return this.call(token, `/v1/usage/daily?${rangeQuery(range)}`);
  }
  funnel(token: string, range: UsageRange) {
    return this.call(token, `/v1/usage/funnel?${rangeQuery(range)}`);
  }

  private call(token: string, path: string) {
    return callJson({ baseUrl: this.baseUrl, token, method: 'GET', path });
  }
}
