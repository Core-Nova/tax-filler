import { downstreamFetch } from './downstream.js';
import { Readable } from 'node:stream';
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** The PDF of a preparation: a stream when the answer is 200, else the parsed problem. */
export type PdfResponse =
  { status: 200; contentType: string; stream: Readable } | { status: number; body: unknown };

/** Calls to submission-service on behalf of the signed-in user. */
export interface SubmissionClient {
  list(token: string, caseId: string): Promise<UpstreamResponse>;
  create(
    token: string,
    body: { caseId: string; caseVersion: number },
    idempotencyKey: string,
  ): Promise<UpstreamResponse>;
  get(token: string, preparationId: string): Promise<UpstreamResponse>;
  pdf(token: string, preparationId: string): Promise<PdfResponse>;
}

export class HttpSubmissionClient implements SubmissionClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 4000,
    private pdfTimeoutMs = 30000,
  ) {}

  list(token: string, caseId: string) {
    return this.json(token, 'GET', `/v1/preparations?caseId=${encodeURIComponent(caseId)}`);
  }
  create(token: string, body: { caseId: string; caseVersion: number }, idempotencyKey: string) {
    // rendering the PDF happens inside this call, so it gets the longer limit
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method: 'POST',
      path: '/v1/preparations',
      body,
      timeoutMs: this.pdfTimeoutMs,
      headers: { 'idempotency-key': idempotencyKey },
    });
  }
  get(token: string, preparationId: string) {
    return this.json(token, 'GET', `/v1/preparations/${encodeURIComponent(preparationId)}`);
  }

  /** The bytes are streamed through; nothing is buffered or written to disk. */
  async pdf(token: string, preparationId: string): Promise<PdfResponse> {
    const res = await downstreamFetch(
      new URL(`/v1/preparations/${encodeURIComponent(preparationId)}/form.pdf`, this.baseUrl),
      { headers: { authorization: `Bearer ${token}`, accept: 'application/pdf' } },
      { timeoutMs: this.pdfTimeoutMs },
    );
    if (res.status === 200 && res.body) {
      return {
        status: 200,
        contentType: res.headers.get('content-type') ?? 'application/pdf',
        stream: Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]),
      };
    }
    let body: unknown;
    try {
      body = JSON.parse(await res.text());
    } catch {
      body = undefined;
    }
    return { status: res.status, body };
  }

  private json(token: string, method: string, path: string) {
    return callJson({ baseUrl: this.baseUrl, token, method, path, timeoutMs: this.timeoutMs });
  }
}
