import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ErasureId, ErasureRequestBody } from '../schemas/firmErasure.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const BASE = '/api/firm/v1/erasure-requests';
const UPSTREAM = '/v1/firms/current/erasure-requests';

/** Forwards one call to identity-service with the member's own token and relays its answer, refusals included. */
function forwardToIdentity(
  req: FastifyRequest,
  reply: FastifyReply,
  records: RecordProxy,
  call: { method: 'GET' | 'POST'; path: string; body?: unknown },
) {
  reply.header('cache-control', 'no-store');
  return upstreamOr502(req, reply, () =>
    passCall(records, 'identity', callerOf(req).token, { ...call, headers: {} }),
  );
}

/** The second confirmation and the cancellation: one move on one request. */
function move(records: RecordProxy, step: 'confirmation' | 'cancellation') {
  return (req: FastifyRequest, reply: FastifyReply) => {
    const params = ErasureId.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'erasure_not_found', 'Not found');
    const path = `${UPSTREAM}/${params.data.id.toLowerCase()}/${step}`;
    return forwardToIdentity(req, reply, records, { method: 'POST', path });
  };
}

/**
 * The deletion of the whole firm or of one client group (V48, flag `firm.data_erasure`, decided by identity-service:
 * off, 404). Partners only (403 `partner_only`), asking and confirming with a recent sign-in (403
 * `reauthentication_required`; the app uses `POST /api/v1/account/reauthentication`). identity decides everything; the
 * BFF checks the shape and keeps nothing. A session acting for a client is refused before this (`ownerInPersonOnly`).
 * No portal route reads any of it.
 */
export function registerFirmErasureRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get(BASE, (req, reply) =>
    forwardToIdentity(req, reply, records, { method: 'GET', path: UPSTREAM }),
  );
  app.post(BASE, (req, reply) => {
    const body = ErasureRequestBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forwardToIdentity(req, reply, records, {
      method: 'POST',
      path: UPSTREAM,
      body: body.data,
    });
  });
  app.post(`${BASE}/:id/confirmation`, move(records, 'confirmation'));
  app.post(`${BASE}/:id/cancellation`, move(records, 'cancellation'));
}
