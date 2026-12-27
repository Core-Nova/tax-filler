import { downstreamFetch } from './downstream.js';
import type { UpstreamResponse } from '../upstream.js';

export interface JsonCall {
  baseUrl: string;
  token: string;
  method: string;
  /** Path with its query string, already encoded. */
  path: string;
  body?: unknown;
  /** Bytes sent as they are instead of `body` (the `content-type` header says what they are). */
  raw?: Buffer;
  /** Deadline of the whole call, retries included; the service's configured limit or the default without it. */
  timeoutMs?: number;
  /** How long the answer's first byte may take; the default (about a second) without it. */
  connectTimeoutMs?: number;
  /** Extra request headers such as `if-match`, `idempotency-key` or a `content-type` other than JSON. */
  headers?: Record<string, string>;
  /** A POST that changes nothing and may be repeated (a pure calculation); other calls follow the method. */
  retry?: boolean;
}

/** An answer that is a file, not JSON: a CSV export, a stored document (PDF, JPEG, PNG; AF11) or a VAT file (TX15). */
function isFileType(contentType: string): boolean {
  return /^(text\/csv|application\/(pdf|octet-stream)|image\/(jpeg|png))\b/.test(contentType);
}

/** One JSON call to an internal service with the caller's bearer token; the body is parsed if it is JSON. */
export async function callJson(call: JsonCall): Promise<UpstreamResponse> {
  // a tokenless call (a public read, the anonymous sign-up) sends no `authorization` at all, never an empty bearer
  const headers: Record<string, string> = {
    ...(call.token ? { authorization: `Bearer ${call.token}` } : {}),
    accept: 'application/json',
    ...call.headers,
  };
  if (call.body !== undefined && headers['content-type'] === undefined) {
    headers['content-type'] = 'application/json';
  }
  const res = await downstreamFetch(
    new URL(call.path, call.baseUrl),
    {
      method: call.method,
      headers,
      ...(call.raw ? { body: call.raw } : {}),
      ...(call.body !== undefined ? { body: JSON.stringify(call.body) } : {}),
    },
    {
      ...(call.timeoutMs !== undefined ? { timeoutMs: call.timeoutMs } : {}),
      ...(call.retry !== undefined ? { retry: call.retry } : {}),
      ...(call.connectTimeoutMs !== undefined ? { connectTimeoutMs: call.connectTimeoutMs } : {}),
    },
  );
  if (isFileType(res.headers.get('content-type') ?? '') && res.ok) {
    const bytes = Buffer.from(await res.arrayBuffer());
    return {
      status: res.status,
      body: undefined,
      file: {
        contentType: res.headers.get('content-type') ?? 'text/csv',
        disposition: res.headers.get('content-disposition') ?? 'attachment',
        bytes,
      },
    };
  }
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }
  const etag = res.headers.get('etag');
  return etag ? { status: res.status, body: parsed, etag } : { status: res.status, body: parsed };
}
