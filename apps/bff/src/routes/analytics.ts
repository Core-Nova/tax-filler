import type { FastifyInstance, FastifyRequest } from 'fastify';
import { deviceClass, refusesTracking } from '../models/pageView.js';
import { PageViewBody } from '../schemas/analytics.js';
import type { ProductAnalyticsService } from '../services/productAnalytics.js';
import { invalid, problem } from './problem.js';

/** What the limit counts on: the session (signed in with the cookie), the user (bearer), else the client address. */
function limitSubject(req: FastifyRequest): string {
  const auth = req.auth;
  if (auth?.session) return `session:${auth.session.id}`;
  if (auth) return `user:${auth.userId}`;
  return `address:${req.ip}`;
}

/**
 * `POST /api/analytics/view` (OP03): counts one opened screen by its route template. No session and no CSRF token
 * needed (appHooks.ts `ANONYMOUS_POSTS`), like the estimate. A body that is not exactly `{route}` with a template is
 * 400 and nothing is forwarded; otherwise the answer is 204 whether or not anything was sent, except 429 over the
 * limit. The body is never logged.
 */
export function registerAnalyticsRoutes(app: FastifyInstance, analytics: ProductAnalyticsService) {
  app.post('/api/analytics/view', async (req, reply) => {
    const body = PageViewBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const verdict = await analytics.record({
      view: { route: body.data.route, device: deviceClass(req.headers['user-agent']) },
      refusesTracking: refusesTracking(req.headers),
      subject: limitSubject(req),
    });
    if (!verdict.ok) {
      reply.header('retry-after', String(verdict.retryAfterSeconds));
      return problem(req, reply, 429, 'rate_limited', 'Too many requests');
    }
    return reply.code(204).send();
  });
}
