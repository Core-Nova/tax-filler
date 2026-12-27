import type { FastifyReply, FastifyRequest } from 'fastify';
import { isTimedOutAnswer, isTimeout } from '../upstreamErrors.js';
import type { UpstreamResponse } from '../upstream.js';

/** RFC 9457 problem details with a stable `code`; the browser maps codes to text. */
export function problem(
  req: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: string,
  title: string,
) {
  return reply
    .code(status)
    .type('application/problem+json')
    .send({
      type: `https://taxfiller.example/problems/${code}`,
      title,
      status,
      code,
      requestId: req.id,
    });
}

/**
 * Passes an internal service's answer on. Client errors keep their status and stable code;
 * anything else becomes a generic upstream error, so internals never reach the browser.
 */
export function relay(req: FastifyRequest, reply: FastifyReply, res: UpstreamResponse) {
  if (res.status >= 200 && res.status < 300) return reply.code(res.status).send(res.body);
  if (isTimedOutAnswer(res))
    return problem(req, reply, 504, 'upstream_timeout', 'Please try again');
  if (res.status >= 400 && res.status < 500) {
    const code = (res.body as { code?: string } | undefined)?.code ?? 'request_failed';
    const status = res.status === 401 ? 502 : res.status;
    return problem(req, reply, status, code, 'The request could not be completed');
  }
  return problem(req, reply, 502, 'upstream_error', 'Please try again');
}

/** bff.yaml "Errors": `upstream_error` on the taxpayer routes (`/api/v1`), `upstream_unavailable` on admin and firm routes. */
const defaultFailureCode = (req: FastifyRequest) =>
  req.url.startsWith('/api/v1/') ? 'upstream_error' : 'upstream_unavailable';

/**
 * The answer for a call that got no answer: 504 `upstream_timeout` when the service ran out of time, otherwise 502 with
 * `code` (by default `upstream_error` for taxpayer routes, `upstream_unavailable` for admin and firm routes).
 */
export function upstreamFailure(
  req: FastifyRequest,
  reply: FastifyReply,
  err: unknown,
  code = defaultFailureCode(req),
) {
  if (isTimeout(err)) return problem(req, reply, 504, 'upstream_timeout', 'Please try again');
  return problem(req, reply, 502, code, 'Please try again');
}

/** Runs an upstream call and relays it; a call that throws (timeout, connection refused) is a 502. */
export async function forward(
  req: FastifyRequest,
  reply: FastifyReply,
  call: () => Promise<UpstreamResponse>,
) {
  try {
    return relay(req, reply, await call());
  } catch (e) {
    req.log.warn({ err: (e as Error).message }, 'upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

export function invalid(req: FastifyRequest, reply: FastifyReply) {
  return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
}

/** A problem that also lists field errors or the warning codes still to acknowledge (never values). */
export function problemWith(
  req: FastifyRequest,
  reply: FastifyReply,
  failure: { status: number; code: string; errors?: unknown; codes?: unknown; parts?: unknown },
) {
  return reply
    .code(failure.status)
    .type('application/problem+json')
    .send({
      type: `https://taxfiller.example/problems/${failure.code}`,
      title: 'The request could not be completed',
      status: failure.status,
      code: failure.code,
      requestId: req.id,
      ...(failure.errors ? { errors: failure.errors } : {}),
      ...(failure.codes ? { codes: failure.codes } : {}),
      ...(failure.parts ? { parts: failure.parts } : {}),
    });
}

/** The record `version` of an envelope as an `ETag` value (`"7"`), when the service sent none. */
function versionTag(body: unknown): string | undefined {
  const version = (body as { version?: unknown } | undefined)?.version;
  return typeof version === 'number' ? `"${version}"` : undefined;
}

/** The 503 answers relayed as they are; `address_unavailable` is notification-service without identity's answer (AF21). */
const UNAVAILABLE_CODES = new Set([
  'document_unavailable',
  'audit_unavailable',
  'identity_unavailable',
  'address_unavailable',
  'text_settings_unavailable',
  // AF57: filing-service opening a firm's client's case (her data key, identity's grants, the pack registry)
  'keys_unavailable',
  'grants_unavailable',
  'engine_unavailable',
  // TX15: accounting-service asks practice-service whose client an entity is
  'practice_unavailable',
]);

/**
 * Passes a firm service's answer on as it is (AX13, bff-firm.yaml "Errors"): a 2xx with its body and `ETag`; a client
 * error with its status and problem body unchanged (`record_changed` with `currentVersion`, `record_locked` with
 * `lockReason`, deny reasons); 503 `audit_unavailable` and `identity_unavailable` (a portal invitation that could not be
 * made) stay 503. A 401 from a service and any other 5xx are the BFF's
 * problem, not the caller's: 502 `upstream_error`.
 */
export function passThrough(req: FastifyRequest, reply: FastifyReply, res: UpstreamResponse) {
  const code = (res.body as { code?: unknown } | undefined)?.code;
  if (res.status >= 200 && res.status < 300) {
    const etag = res.etag ?? versionTag(res.body);
    if (etag) reply.header('etag', etag);
    return res.status === 204 || res.body === undefined
      ? reply.code(res.status).send()
      : reply.code(res.status).send(res.body);
  }
  const clientError = res.status >= 400 && res.status < 500 && res.status !== 401;
  const unavailable = res.status === 503 && UNAVAILABLE_CODES.has(String(code));
  if ((clientError || unavailable) && typeof code === 'string') {
    return reply.code(res.status).type('application/problem+json').send(res.body);
  }
  if (clientError) return problem(req, reply, res.status, 'request_failed', 'Request failed');
  return problem(req, reply, 502, 'upstream_error', 'Please try again');
}
