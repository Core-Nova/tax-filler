import type { FastifyInstance } from 'fastify';
import { CaseParams } from '../schemas/finish.js';
import type { CaseDeletionService } from '../services/caseDeletion.js';
import { problem, problemWith } from './problem.js';

/**
 * Deleting one draft return (V49). Owner in person only: a session that acts for a client is refused before this route
 * by the acting hook (`ownerInPersonOnly`, models/delegation.ts), and filing-service refuses a delegated token.
 */
export function registerCaseDeletionRoutes(
  app: FastifyInstance,
  deletion: CaseDeletionService,
): void {
  app.delete('/api/v1/cases/:id', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    const header = req.headers['if-match'];
    const ifMatch = typeof header === 'string' ? header : undefined;
    const outcome = await deletion.remove(req.auth.token, params.data.id, ifMatch);
    reply.header('cache-control', 'no-store');
    return outcome.ok ? reply.code(204).send() : problemWith(req, reply, outcome);
  });
}
