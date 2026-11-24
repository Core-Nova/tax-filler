import type { FastifyReply, FastifyRequest } from 'fastify';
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
  if (res.status >= 400 && res.status < 500) {
    const code = (res.body as { code?: string } | undefined)?.code ?? 'request_failed';
    const status = res.status === 401 ? 502 : res.status;
    return problem(req, reply, status, code, 'The request could not be completed');
  }
  return problem(req, reply, 502, 'upstream_error', 'Please try again');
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
    return problem(req, reply, 502, 'upstream_unavailable', 'Please try again');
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
