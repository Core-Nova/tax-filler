import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** The filing-service calls the finish routes use (details, computation, missing, transitions). */
export interface FinishFilingClient {
  listCases(token: string): Promise<UpstreamResponse>;
  /** The current interview step (no `at`): progress and whether every question is answered. */
  interview(token: string, caseId: string): Promise<UpstreamResponse>;
  getCase(token: string, caseId: string): Promise<UpstreamResponse>;
  details(token: string, caseId: string, reveal: boolean): Promise<UpstreamResponse>;
  putDetails(
    token: string,
    caseId: string,
    body: unknown,
    ifMatch: string | undefined,
  ): Promise<UpstreamResponse>;
  computation(token: string, caseId: string): Promise<UpstreamResponse>;
  missing(token: string, caseId: string): Promise<UpstreamResponse>;
  caseDocuments(token: string, caseId: string): Promise<UpstreamResponse>;
  /** A status change; it does not change the case version. `note` only with a send-back (PV11). */
  transition(
    token: string,
    caseId: string,
    to: string,
    ifMatch: string,
    note?: string,
  ): Promise<UpstreamResponse>;
}

export class HttpFinishFilingClient implements FinishFilingClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  listCases(token: string) {
    return this.call(token, 'GET', '/v1/cases');
  }
  interview(token: string, caseId: string) {
    return this.call(token, 'GET', path(caseId, '/interview'));
  }
  getCase(token: string, caseId: string) {
    return this.call(token, 'GET', path(caseId, ''));
  }
  details(token: string, caseId: string, reveal: boolean) {
    return this.call(token, 'GET', path(caseId, `/details${reveal ? '?reveal=egn' : ''}`));
  }
  putDetails(token: string, caseId: string, body: unknown, ifMatch: string | undefined) {
    return this.call(token, 'PUT', path(caseId, '/details'), body, ifMatch);
  }
  computation(token: string, caseId: string) {
    return this.call(token, 'GET', path(caseId, '/computation'));
  }
  missing(token: string, caseId: string) {
    return this.call(token, 'GET', path(caseId, '/missing'));
  }
  caseDocuments(token: string, caseId: string) {
    return this.call(token, 'GET', path(caseId, '/documents'));
  }
  transition(token: string, caseId: string, to: string, ifMatch: string, note?: string) {
    const body = note === undefined ? { to } : { to, note };
    return this.call(token, 'POST', path(caseId, '/transitions'), body, ifMatch);
  }

  private call(token: string, method: string, path: string, body?: unknown, ifMatch?: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method,
      path,
      body,
      timeoutMs: this.timeoutMs,
      ...(ifMatch ? { headers: { 'if-match': ifMatch } } : {}),
    });
  }
}

/** `/v1/cases/<id><suffix>` with the id encoded. */
function path(caseId: string, suffix: string): string {
  return `/v1/cases/${encodeURIComponent(caseId)}${suffix}`;
}
