import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** admin-service's flag API on behalf of the signed-in admin. An interface so tests can fake it. */
export interface AdminFlagsClient {
  list(token: string, environment: string | undefined): Promise<UpstreamResponse>;
  update(
    token: string,
    key: string,
    environment: string | undefined,
    rule: unknown,
  ): Promise<UpstreamResponse>;
  history(token: string, key: string, environment: string | undefined): Promise<UpstreamResponse>;
  evaluate(token: string, key: string, query: string): Promise<UpstreamResponse>;
}

function envQuery(environment: string | undefined): string {
  return environment ? `?environment=${encodeURIComponent(environment)}` : '';
}

export class HttpAdminFlagsClient implements AdminFlagsClient {
  constructor(private baseUrl: string) {}

  list(token: string, environment: string | undefined) {
    return this.call(token, 'GET', `/v1/admin/flags${envQuery(environment)}`);
  }
  update(token: string, key: string, environment: string | undefined, rule: unknown) {
    const path = `/v1/admin/flags/${encodeURIComponent(key)}${envQuery(environment)}`;
    return this.call(token, 'PUT', path, rule);
  }
  history(token: string, key: string, environment: string | undefined) {
    const path = `/v1/admin/flags/${encodeURIComponent(key)}/history${envQuery(environment)}`;
    return this.call(token, 'GET', path);
  }
  evaluate(token: string, key: string, query: string) {
    return this.call(token, 'GET', `/v1/admin/flags/${encodeURIComponent(key)}/evaluate?${query}`);
  }

  private call(token: string, method: string, path: string, body?: unknown) {
    return callJson({ baseUrl: this.baseUrl, token, method, path, body });
  }
}
