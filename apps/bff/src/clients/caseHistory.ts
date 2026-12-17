import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** filing-service's history, compare and restore (PV19), called with the caller's token (the acting one while acting). */
export interface CaseHistoryClient {
  history(token: string, caseId: string): Promise<UpstreamResponse>;
  compare(token: string, caseId: string, from: number, to: number): Promise<UpstreamResponse>;
  restore(
    token: string,
    caseId: string,
    body: { version: number },
    ifMatch?: string,
  ): Promise<UpstreamResponse>;
}

const base = (caseId: string) => `/v1/cases/${encodeURIComponent(caseId)}`;

export class HttpCaseHistoryClient implements CaseHistoryClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  history(token: string, caseId: string) {
    return this.call(token, 'GET', `${base(caseId)}/history`);
  }
  compare(token: string, caseId: string, from: number, to: number) {
    return this.call(token, 'GET', `${base(caseId)}/versions/${from}/compare/${to}`);
  }
  restore(token: string, caseId: string, body: { version: number }, ifMatch?: string) {
    const headers = ifMatch ? { 'if-match': ifMatch } : undefined;
    return this.call(token, 'POST', `${base(caseId)}/restore`, body, headers);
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
      body,
      timeoutMs: this.timeoutMs,
      ...(headers ? { headers } : {}),
    });
  }
}
