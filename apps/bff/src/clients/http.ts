import type { UpstreamResponse } from '../upstream.js';

export interface JsonCall {
  baseUrl: string;
  token: string;
  method: string;
  /** Path with its query string, already encoded. */
  path: string;
  body?: unknown;
  timeoutMs?: number;
  /** Extra request headers such as `if-match`, `idempotency-key` or a `content-type` other than JSON. */
  headers?: Record<string, string>;
}

/** One JSON call to an internal service with the caller's bearer token; the body is parsed if it is JSON. */
export async function callJson(call: JsonCall): Promise<UpstreamResponse> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${call.token}`,
    accept: 'application/json',
    ...call.headers,
  };
  if (call.body !== undefined && headers['content-type'] === undefined) {
    headers['content-type'] = 'application/json';
  }
  const res = await fetch(new URL(call.path, call.baseUrl), {
    method: call.method,
    headers,
    signal: AbortSignal.timeout(call.timeoutMs ?? 4000),
    ...(call.body !== undefined ? { body: JSON.stringify(call.body) } : {}),
  });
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
