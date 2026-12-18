import type { FastifyInstance, FastifyRequest } from 'fastify';
import { RecordIdParams } from '../schemas/firm.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { problem } from './problem.js';

function clientIdOf(req: FastifyRequest): string | undefined {
  const params = RecordIdParams.safeParse(req.params);
  return params.success ? params.data.id : undefined;
}

/**
 * The firm side of live chat (AF15, flag `firm.live_chat` in conversation-service): `GET /api/firm/v1/clients/{id}/chat`
 * (the member's unread count in the client's chat and when the client last read it) and `POST .../chat/read` (the
 * member's own read marker), with the member's own token; conversation-service decides (`mail.read` on the client, a
 * restricted client or the flag off is its 404, relayed). The messages themselves are the `messages` records
 * (`?client=`), sent with `POST /api/firm/v1/messages`.
 */
export function registerFirmChatRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/clients/:id/chat', async (req, reply) => {
    const id = clientIdOf(req);
    if (!id) return problem(req, reply, 404, 'not_found', 'Not found');
    const path = `/v1/chat/state?client=${id}`;
    return upstreamOr502(req, reply, () =>
      passCall(records, 'conversation', callerOf(req).token, { method: 'GET', path, headers: {} }),
    );
  });

  app.post('/api/firm/v1/clients/:id/chat/read', async (req, reply) => {
    const id = clientIdOf(req);
    if (!id) return problem(req, reply, 404, 'not_found', 'Not found');
    const path = `/v1/chat/read?client=${id}`;
    return upstreamOr502(req, reply, () =>
      passCall(records, 'conversation', callerOf(req).token, { method: 'POST', path, headers: {} }),
    );
  });
}
