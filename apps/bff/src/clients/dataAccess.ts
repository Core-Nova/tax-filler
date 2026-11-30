import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** Paging of "who saw my data", already validated. */
export interface DataAccessQuery {
  cursor?: string | undefined;
  limit?: number | undefined;
}

/** audit-service `GET /v1/audit/me`, called with the user's own token. */
export interface DataAccessClient {
  list(token: string, query: DataAccessQuery): Promise<UpstreamResponse>;
}

export class HttpDataAccessClient implements DataAccessClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  list(token: string, query: DataAccessQuery) {
    const params = new URLSearchParams();
    if (query.cursor !== undefined) params.set('cursor', query.cursor);
    if (query.limit !== undefined) params.set('limit', String(query.limit));
    const qs = params.toString();
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: `/v1/audit/me${qs ? `?${qs}` : ''}`,
      timeoutMs: this.timeoutMs,
    });
  }
}
