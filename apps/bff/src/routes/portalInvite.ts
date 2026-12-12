import type { FastifyInstance } from 'fastify';
import { AcceptBody } from '../schemas/delegation.js';
import type { PortalInviteService } from '../services/portalInvite.js';
import type { RefreshSessionNow } from './firmInvite.js';
import { invalid, problem, problemWith } from './problem.js';

export interface PortalInviteDeps {
  invites: PortalInviteService;
}

/**
 * Joining a firm's client portal. Under `/api/v1`, not `/api/portal`: the person is no contact yet, so the portal
 * gate (token `ws_roles`) would answer 404. The code is read from the body only.
 */
export function registerPortalInviteRoutes(
  app: FastifyInstance,
  { invites }: PortalInviteDeps,
  refreshNow: RefreshSessionNow,
): void {
  app.post('/api/v1/portal-invitations/accept', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = AcceptBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const sessionId = req.auth.session?.id;
    const outcome = await invites.accept(req.auth.token, body.data.code, async () =>
      sessionId ? refreshNow(sessionId) : false,
    );
    reply.header('cache-control', 'no-store');
    if (!outcome.ok) return problemWith(req, reply, outcome);
    req.log.info({ userId: req.auth.userId, ready: outcome.value.ready }, 'joined a client portal');
    return reply.code(outcome.status).send(outcome.value);
  });
}
