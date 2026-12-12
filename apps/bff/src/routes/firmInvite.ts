import type { FastifyInstance } from 'fastify';
import { AcceptBody } from '../schemas/delegation.js';
import type { FirmInviteService } from '../services/firmInvite.js';
import { invalid, problem, problemWith } from './problem.js';

export interface FirmInviteDeps {
  invites: FirmInviteService;
}

/** Renews the tokens of one session now, whatever their remaining lifetime; false when that failed. */
export type RefreshSessionNow = (sessionId: string) => Promise<boolean>;

/**
 * Joining a firm (AX04). Under `/api/v1`, not `/api/firm`: the person is not a member yet, so the firm gate
 * (token `ws`) would answer 404. The code is read from the body only. On success a cookie session is renewed
 * at once, so the new token carries `ws` and the firm workspace opens without another sign-in.
 */
export function registerFirmInviteRoutes(
  app: FastifyInstance,
  { invites }: FirmInviteDeps,
  refreshNow: RefreshSessionNow,
): void {
  app.post('/api/v1/firm-invitations/accept', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = AcceptBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const sessionId = req.auth.session?.id;
    const outcome = await invites.accept(req.auth.token, body.data.code, async () =>
      sessionId ? refreshNow(sessionId) : false,
    );
    reply.header('cache-control', 'no-store');
    if (!outcome.ok) return problemWith(req, reply, outcome);
    req.log.info({ userId: req.auth.userId }, 'joined a firm');
    return reply.code(outcome.status).send(outcome.value);
  });
}
