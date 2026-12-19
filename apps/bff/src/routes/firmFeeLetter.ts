import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { IfMatch, RecordIdParams } from '../schemas/firm.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

/** A percent as practice-service writes it (`-50` to `100`, up to two decimals); the service checks the range. */
const FeeChangeBody = z.object({ percent: z.string().regex(/^-?\d{1,3}(\.\d{1,2})?$/) }).strict();

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/**
 * The fee-change letter of a proposal (AF36, flag `firm.proposals` in practice-service, which answers 404 while it is
 * off): `GET /proposals/{id}/fee-letter` reads the newest letter, draft or sent (`client.read`), and
 * `POST /proposals/{id}/fee-change` applies a percent to a draft (`proposal.write`, `If-Match`), which drafts the
 * letter. Both go to practice-service with the member's own token; the service decides permission, client access and
 * the notice period (400 `notice_period` on `lines[i].from`), and its answer comes back unchanged.
 */
export function registerFirmFeeLetterRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/proposals/:id/fee-letter', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const path = `/v1/proposals/${encodeURIComponent(params.data.id)}/fee-letter`;
    return upstreamOr502(req, reply, () =>
      passCall(records, 'practice', callerOf(req).token, { method: 'GET', path, headers: {} }),
    );
  });

  app.post('/api/firm/v1/proposals/:id/fee-change', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = FeeChangeBody.safeParse(req.body);
    const ifMatch = IfMatch.safeParse(req.headers['if-match']);
    if (!body.success || !ifMatch.success) return invalid(req, reply);
    const path = `/v1/proposals/${encodeURIComponent(params.data.id)}/fee-change`;
    return upstreamOr502(req, reply, () =>
      passCall(records, 'practice', callerOf(req).token, {
        method: 'POST',
        path,
        headers: { 'if-match': ifMatch.data },
        body: body.data,
      }),
    );
  });
}
