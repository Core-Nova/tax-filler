import type { FastifyInstance } from 'fastify';
import { ClientQuery } from '../schemas/portal.js';
import type { ChatStateService } from '../services/chatState.js';
import { upstreamOr502 } from './firmContext.js';
import { serveEventStream, type FirmEventDeps } from './firmEvents.js';
import { clientOr, portalCallerOf } from './portalContext.js';
import { invalid } from './problem.js';

/** What the portal's live chat needs (AF15): the chat state calls and, when NATS is there, the portal event hub. */
export interface PortalLiveDeps {
  chat: ChatStateService;
  /** The portal stream (`chat.changed` of the contact's own client groups); absent: the route does not exist. */
  events?: FirmEventDeps;
}

/**
 * The portal's live chat (AF15, bff-firm.yaml): `GET /api/portal/v1/chat` (the contact's unread count and when the firm
 * last read), `POST /api/portal/v1/chat/read` (their read marker) and `GET /api/portal/v1/events` (server-sent
 * `chat.changed` with the thread id for the client groups the contact has an active portal access to, as the gate read
 * them when the stream opened). The portal gate has run.
 */
export function registerPortalChatRoutes(app: FastifyInstance, deps: PortalLiveDeps): void {
  app.get('/api/portal/v1/chat', async (req, reply) => {
    const query = ClientQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const { token } = portalCallerOf(req);
    return upstreamOr502(req, reply, () => deps.chat.state(token, clientId));
  });

  app.post('/api/portal/v1/chat/read', async (req, reply) => {
    const query = ClientQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const { token } = portalCallerOf(req);
    return upstreamOr502(req, reply, () => deps.chat.markRead(token, clientId));
  });

  const events = deps.events;
  if (!events) return;
  app.get('/api/portal/v1/events', async (req, reply) => {
    const caller = portalCallerOf(req);
    serveEventStream(req, reply, events, {
      memberId: caller.claims.accountId,
      firmId: caller.claims.firmId,
      token: caller.token,
      clientIds: [...new Set(caller.accesses.map((a) => a.clientId))],
    });
  });
}
