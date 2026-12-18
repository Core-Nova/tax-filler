import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { FirmService } from '../models/records.js';
import { handBackView, partOf, type PartSummary } from '../services/handBack.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf } from './firmContext.js';

async function part(
  records: RecordProxy,
  service: FirmService,
  token: string,
  log: FastifyBaseLogger,
): Promise<PartSummary> {
  try {
    const res = await passCall(records, service, token, {
      method: 'GET',
      path: '/v1/hand-back',
      headers: {},
    });
    return partOf(res.status, res.body);
  } catch (e) {
    log.warn({ err: (e as Error).name }, 'hand-back upstream call failed');
    return undefined;
  }
}

/**
 * `GET /api/firm/v1/hand-back` (AF05, flag `firm.absence_cover`): what the cover took of the caller's tasks and inbox
 * while they were away, from work-service and conversation-service with the caller's token. The services decide (each
 * answers only for the caller); a service that does not answer is named in `partial`.
 */
export function registerHandBackRoute(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/hand-back', async (req, reply) => {
    const { token } = callerOf(req);
    const [work, conversation] = await Promise.all([
      part(records, 'work', token, req.log),
      part(records, 'conversation', token, req.log),
    ]);
    return reply.code(200).send(handBackView(work, conversation));
  });
}
