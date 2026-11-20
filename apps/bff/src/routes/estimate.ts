import type { FastifyInstance } from 'fastify';
import { EstimateBody } from '../schemas/estimate.js';
import type { EstimateService } from '../services/estimate.js';
import { invalid, problem, problemWith } from './problem.js';

/**
 * `POST /api/v1/estimate`: no session and no CSRF token (no cookie is used), limited per client
 * address. The body holds amounts: it is validated, passed on and never logged.
 */
export function registerEstimateRoutes(app: FastifyInstance, estimate: EstimateService): void {
  app.post('/api/v1/estimate', async (req, reply) => {
    const gate = await estimate.allowed(req.ip);
    if (!gate.ok) {
      reply.header('retry-after', String(gate.retryAfterSeconds));
      return problem(req, reply, 429, 'rate_limited', 'Too many requests');
    }
    const body = EstimateBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const outcome = await estimate.estimate(body.data);
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(outcome.status).send(outcome.value);
  });
}
