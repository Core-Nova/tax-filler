import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

export interface NewBreakGlassRequest {
  ticket: string;
  reason: string;
  userId: string;
}

export type BreakGlassDecision = 'approve' | 'reject';

/** identity-service's break-glass API (PV13), called with the signed-in staff member's own token. */
export interface BreakGlassClient {
  request(token: string, body: NewBreakGlassRequest): Promise<UpstreamResponse>;
  mine(token: string): Promise<UpstreamResponse>;
  pending(token: string): Promise<UpstreamResponse>;
  decide(token: string, id: string, decision: BreakGlassDecision): Promise<UpstreamResponse>;
  /** Exchanges an approved request for the read-only token (once). */
  open(token: string, id: string): Promise<UpstreamResponse>;
  end(token: string, id: string): Promise<UpstreamResponse>;
}

/** filing-service reads made with the break-glass token: only the user named in its `bg` claim is readable. */
export interface BreakGlassReader {
  cases(token: string): Promise<UpstreamResponse>;
  getCase(token: string, caseId: string): Promise<UpstreamResponse>;
  /** `GET /v1/cases/{id}/answers`: case and stored answers, a pure read (nothing tidied or changed). */
  answers(token: string, caseId: string): Promise<UpstreamResponse>;
  documents(token: string, caseId: string): Promise<UpstreamResponse>;
}

const id = (value: string) => encodeURIComponent(value);

export class HttpBreakGlassClient implements BreakGlassClient {
  constructor(private readonly baseUrl: string) {}

  request(token: string, body: NewBreakGlassRequest) {
    return this.call(token, 'POST', '/v1/admin/break-glass', body);
  }
  mine(token: string) {
    return this.call(token, 'GET', '/v1/admin/break-glass/mine');
  }
  pending(token: string) {
    return this.call(token, 'GET', '/v1/admin/break-glass');
  }
  decide(token: string, sessionId: string, decision: BreakGlassDecision) {
    return this.call(token, 'POST', `/v1/admin/break-glass/${id(sessionId)}/${decision}`);
  }
  open(token: string, sessionId: string) {
    return this.call(token, 'POST', `/v1/admin/break-glass/${id(sessionId)}/token`);
  }
  end(token: string, sessionId: string) {
    return this.call(token, 'POST', `/v1/admin/break-glass/${id(sessionId)}/end`);
  }

  private call(token: string, method: string, path: string, body?: unknown) {
    return callJson({ baseUrl: this.baseUrl, token, method, path, body });
  }
}

export class HttpBreakGlassReader implements BreakGlassReader {
  constructor(private readonly filingUrl: string) {}

  cases(token: string) {
    return this.get(token, '/v1/cases');
  }
  getCase(token: string, caseId: string) {
    return this.get(token, `/v1/cases/${id(caseId)}`);
  }
  answers(token: string, caseId: string) {
    return this.get(token, `/v1/cases/${id(caseId)}/answers`);
  }
  documents(token: string, caseId: string) {
    return this.get(token, `/v1/cases/${id(caseId)}/documents`);
  }

  private get(token: string, path: string) {
    return callJson({ baseUrl: this.filingUrl, token, method: 'GET', path });
  }
}
