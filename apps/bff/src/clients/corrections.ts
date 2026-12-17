import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** filing-service's corrective returns (PV20), called with the caller's token (the acting one while acting). */
export interface CorrectionsClient {
  start(token: string, caseId: string): Promise<UpstreamResponse>;
  state(token: string, caseId: string): Promise<UpstreamResponse>;
}

const base = (caseId: string) => `/v1/cases/${encodeURIComponent(caseId)}`;

export class HttpCorrectionsClient implements CorrectionsClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  start(token: string, caseId: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: `${base(caseId)}/corrections`,
      timeoutMs: this.timeoutMs,
    });
  }

  state(token: string, caseId: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: `${base(caseId)}/correction`,
      timeoutMs: this.timeoutMs,
    });
  }
}
