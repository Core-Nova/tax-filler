import type { FastifyInstance } from 'fastify';
import type { BootstrapService } from '../services/bootstrap.js';
import { problem } from './problem.js';

/**
 * `GET /api/v1/bootstrap` (GQ06): the entry gates' answers in one call. Needs a session (401 otherwise); a part that
 * cannot be read is `unavailable` and the rest still answer 200.
 */
export function registerBootstrapRoute(app: FastifyInstance, bootstrap: BootstrapService): void {
  app.get('/api/v1/bootstrap', async (req, reply) => {
    const auth = req.auth;
    if (!auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return reply
      .header('cache-control', 'no-store')
      .code(200)
      .send(await bootstrap.bootstrap(auth));
  });
}
