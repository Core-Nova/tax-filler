import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** filing-service's document requests (N12), called with the caller's token (the acting one while acting). */
export interface DocumentRequestClient {
  list(token: string, caseId: string): Promise<UpstreamResponse>;
  create(token: string, caseId: string, body: unknown): Promise<UpstreamResponse>;
  dismiss(
    token: string,
    item: { caseId: string; requestId: string; itemId: string },
    body: unknown,
  ): Promise<UpstreamResponse>;
  cancel(token: string, caseId: string, requestId: string): Promise<UpstreamResponse>;
}

const base = (caseId: string) => `/v1/cases/${encodeURIComponent(caseId)}/document-requests`;

export class HttpDocumentRequestClient implements DocumentRequestClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
  ) {}

  list(token: string, caseId: string) {
    return this.call(token, 'GET', base(caseId));
  }
  create(token: string, caseId: string, body: unknown) {
    return this.call(token, 'POST', base(caseId), body);
  }
  dismiss(
    token: string,
    item: { caseId: string; requestId: string; itemId: string },
    body: unknown,
  ) {
    const path = `${base(item.caseId)}/${encodeURIComponent(item.requestId)}/items/${encodeURIComponent(item.itemId)}/dismiss`;
    return this.call(token, 'POST', path, body);
  }
  cancel(token: string, caseId: string, requestId: string) {
    return this.call(token, 'POST', `${base(caseId)}/${encodeURIComponent(requestId)}/cancel`);
  }

  private call(token: string, method: string, path: string, body?: unknown) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method,
      path,
      body,
      timeoutMs: this.timeoutMs,
    });
  }
}
