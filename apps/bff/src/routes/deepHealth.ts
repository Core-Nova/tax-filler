import type { FastifyInstance } from 'fastify';
import type { RateLimiter } from '../rateLimit.js';
import type { DeepHealthService } from '../services/deepHealth.js';
import { problem } from './problem.js';

/** Calls per address and window: a probe every 15 s from a few places stays far below it. */
const DEEP_HEALTH_LIMIT = 30;
const DEEP_HEALTH_WINDOW_SECONDS = 60;

export interface DeepHealthDeps {
  service: DeepHealthService;
  limiter: RateLimiter;
}

/**
 * OP19: `GET /api/v1/health/deep`, the synthetic check that touches the database through the BFF: `UP` (200) when
 * identity-service answers its health with `UP` (its database included), else `DOWN` (503). No session; the answer
 * carries no detail (which part failed stays in the service's own health and logs). Limited by address.
 */
export function registerDeepHealthRoute(app: FastifyInstance, deps: DeepHealthDeps): void {
  app.get('/api/v1/health/deep', async (req, reply) => {
    const verdict = await deps.limiter.hit(
      'health-deep',
      req.ip,
      DEEP_HEALTH_LIMIT,
      DEEP_HEALTH_WINDOW_SECONDS,
    );
    if (!verdict.allowed) {
      reply.header('retry-after', String(verdict.retryAfterSeconds));
      return problem(req, reply, 429, 'rate_limited', 'Too many tries');
    }
    reply.header('cache-control', 'no-store');
    if (await deps.service.up()) return { status: 'UP' };
    return reply.code(503).send({ status: 'DOWN' });
  });
}
