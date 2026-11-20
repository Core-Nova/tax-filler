import type { FastifyInstance } from 'fastify';
import type { HomeService } from '../services/home.js';
import { problem, problemWith } from './problem.js';

/** `GET /api/v1/home`: the stages of the return and the one place to continue. */
export function registerHomeRoute(app: FastifyInstance, home: HomeService): void {
  app.get('/api/v1/home', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const outcome = await home.home({ token: req.auth.token });
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.send(outcome.value);
  });
}
