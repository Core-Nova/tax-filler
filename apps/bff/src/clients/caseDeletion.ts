import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** filing-service's deletion of one draft return (V49), called with the person's own token. */
export interface CaseDeletionClient {
  remove(token: string, caseId: string, ifMatch?: string): Promise<UpstreamResponse>;
}

export class HttpCaseDeletionClient implements CaseDeletionClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  remove(token: string, caseId: string, ifMatch?: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'DELETE',
      path: `/v1/cases/${encodeURIComponent(caseId)}`,
      timeoutMs: this.timeoutMs,
      ...(ifMatch ? { headers: { 'if-match': ifMatch } } : {}),
    });
  }
}
