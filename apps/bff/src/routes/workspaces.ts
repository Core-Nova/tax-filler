import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import type { WorkspaceService } from '../services/workspaces.js';
import type { RefreshSessionNow } from './firmInvite.js';
import { invalid, problem, problemWith } from './problem.js';

export interface WorkspaceDeps {
  workspaces: WorkspaceService;
}

const SwitchBody = z.object({ firmId: uuid() }).strict();

/**
 * The workspace switcher. Under `/api/v1`, not `/api/firm` or `/api/portal`: a person must be able to leave a
 * workspace whatever token they hold now. A cookie session is renewed after a switch so the new token carries the
 * firm; a bearer caller renews its own token.
 */
export function registerWorkspaceRoutes(
  app: FastifyInstance,
  { workspaces }: WorkspaceDeps,
  refreshNow: RefreshSessionNow,
): void {
  app.get('/api/v1/me/firms', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const outcome = await workspaces.list(req.auth.token);
    reply.header('cache-control', 'no-store');
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(outcome.status).send(outcome.value);
  });

  app.post('/api/v1/me/active-firm', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = SwitchBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const sessionId = req.auth.session?.id;
    const outcome = await workspaces.switchTo(req.auth.token, body.data.firmId, async () =>
      sessionId ? refreshNow(sessionId) : false,
    );
    reply.header('cache-control', 'no-store');
    if (!outcome.ok) return problemWith(req, reply, outcome);
    req.log.info({ userId: req.auth.userId }, 'switched the active firm');
    return reply.code(outcome.status).send(outcome.value);
  });
}
