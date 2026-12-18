import type { UpstreamResponse } from '../upstream.js';
import { downstreamFetch } from './downstream.js';
import { callJson } from './http.js';

/** The preparation a link is bound to (AC07), as read from filing- and submission-service. */
export interface ApprovalBinding {
  caseId: string;
  caseVersion: number;
  preparationId: string | null;
}

/**
 * identity-service's approval links (AC07): issuing and listing with the person's own token (a workspace member in
 * person), the link page's steps without a token (the link token, in the body, is the proof).
 */
export interface IdentityApprovalLinksClient {
  issue(
    token: string,
    workspaceId: string,
    taxpayerId: string,
    binding: ApprovalBinding,
  ): Promise<UpstreamResponse>;
  list(token: string, workspaceId: string, taxpayerId: string): Promise<UpstreamResponse>;
  /** `open`, `code` or `verify`: public, the link token (and the code) in the body. */
  step(
    step: 'open' | 'code' | 'verify',
    body: { token: string; code?: string },
  ): Promise<UpstreamResponse>;
}

/** filing-service's approval-link routes (AC07): the approval token in `X-Approval-Token`, never as a bearer token. */
export interface FilingApprovalLinkClient {
  linkedCase(approvalToken: string): Promise<UpstreamResponse>;
  decide(
    approvalToken: string,
    body: { decision: 'approve' | 'decline'; reason?: string | undefined },
  ): Promise<UpstreamResponse>;
}

/** A JSON call without a bearer token (the link steps, the approval token's own header). */
async function anonymousJson(
  url: URL,
  method: string,
  headers: Record<string, string>,
  timeoutMs: number,
  body?: unknown,
): Promise<UpstreamResponse> {
  const res = await downstreamFetch(
    url,
    {
      method,
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    { timeoutMs },
  );
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  return { status: res.status, body: parsed };
}

export class HttpIdentityApprovalLinksClient implements IdentityApprovalLinksClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  private linksPath(workspaceId: string, taxpayerId: string) {
    return `/v1/workspaces/${encodeURIComponent(workspaceId)}/clients/${encodeURIComponent(taxpayerId)}/approval-links`;
  }

  issue(token: string, workspaceId: string, taxpayerId: string, binding: ApprovalBinding) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: this.linksPath(workspaceId, taxpayerId),
      body: binding,
      timeoutMs: this.timeoutMs,
    });
  }

  list(token: string, workspaceId: string, taxpayerId: string) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'GET',
      path: this.linksPath(workspaceId, taxpayerId),
      timeoutMs: this.timeoutMs,
    });
  }

  step(step: 'open' | 'code' | 'verify', body: { token: string; code?: string }) {
    return anonymousJson(
      new URL(`/v1/approval-links/${step}`, this.baseUrl),
      'POST',
      {},
      this.timeoutMs,
      body,
    );
  }
}

export class HttpFilingApprovalLinkClient implements FilingApprovalLinkClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  linkedCase(approvalToken: string) {
    return anonymousJson(
      new URL('/v1/approval-link/case', this.baseUrl),
      'GET',
      { 'x-approval-token': approvalToken },
      this.timeoutMs,
    );
  }

  decide(
    approvalToken: string,
    body: { decision: 'approve' | 'decline'; reason?: string | undefined },
  ) {
    return anonymousJson(
      new URL('/v1/approval-link/decision', this.baseUrl),
      'POST',
      { 'x-approval-token': approvalToken },
      this.timeoutMs,
      body,
    );
  }
}
