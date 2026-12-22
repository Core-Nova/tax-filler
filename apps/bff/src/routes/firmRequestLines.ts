import type { FastifyInstance } from 'fastify';
import { IfMatch } from '../schemas/firm.js';
import { LineParams, RejectBody } from '../schemas/returnPortal.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const MOVES = ['accept', 'reject', 'reopen'] as const;

/**
 * The firm's check of a return's document line (AF58, flag `portal.return_documents` in work-service, off: 404): accept a
 * sent file, reject it with a reason the client sees (never in a notice or an event) or open again a line she answered.
 * Passed to work-service with the member's token (`job.write`) and `If-Match` on the request; problems come back unchanged.
 */
export function registerFirmRequestLineRoutes(app: FastifyInstance, records: RecordProxy): void {
  for (const move of MOVES) {
    app.post(`/api/firm/v1/requests/:id/items/:itemId/${move}`, async (req, reply) => {
      const params = LineParams.safeParse(req.params);
      if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
      const body = move === 'reject' ? RejectBody.safeParse(req.body) : undefined;
      const header = req.headers['if-match'];
      const ifMatch = header === undefined ? undefined : IfMatch.safeParse(header);
      if (body?.success === false || ifMatch?.success === false) return invalid(req, reply);
      const { id, itemId } = params.data;
      return upstreamOr502(req, reply, () =>
        passCall(records, 'work', callerOf(req).token, {
          method: 'POST',
          path: `/v1/requests/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}/${move}`,
          headers: ifMatch?.data ? { 'if-match': ifMatch.data } : {},
          ...(body?.success ? { body: body.data } : {}),
        }),
      );
    });
  }
}
