import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { MemoryRateLimiter, type RateLimiter } from '../rateLimit.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

/** The token of the mailed link: base64url parts joined by a dot, so it is safe as a path segment upstream. */
const LinkBody = z.object({ token: z.string().regex(/^[A-Za-z0-9_.-]{1,256}$/) }).strict();

const LINK_LIMIT = 30;
const LINK_WINDOW_SECONDS = 300;

type Method = 'GET' | 'POST';

/** One limited, anonymous call to notification-service for the link in the body; no token goes upstream. */
async function relay(
  req: FastifyRequest,
  reply: FastifyReply,
  deps: { records: RecordProxy; limiter: RateLimiter },
  method: Method,
) {
  const verdict = await deps.limiter.hit(
    'email-unsubscribe',
    req.ip,
    LINK_LIMIT,
    LINK_WINDOW_SECONDS,
  );
  if (!verdict.allowed) {
    reply.header('retry-after', String(verdict.retryAfterSeconds));
    return problem(req, reply, 429, 'rate_limited', 'Too many tries');
  }
  const body = LinkBody.safeParse(req.body);
  if (!body.success) return invalid(req, reply);
  return upstreamOr502(req, reply, () =>
    passCall(deps.records, 'notification', '', {
      method,
      path: `/v1/email/unsubscribe/${body.data.token}`,
      headers: {},
    }),
  );
}

/**
 * The page of the unsubscribe link in e-mail (U11, `/email/unsubscribe?token=...`): `POST /api/v1/email/unsubscribe/view`
 * names the category and changes nothing, `POST /api/v1/email/unsubscribe` switches it off. No session, no CSRF token
 * and no token upstream: the signed link token is the proof, checked by notification-service (404 while the flag
 * `notifications.email_unsubscribe` is off). The token travels in the body so it stays out of addresses and logs.
 */
export function registerEmailUnsubscribeRoutes(
  app: FastifyInstance,
  records: RecordProxy,
  limiter: RateLimiter = new MemoryRateLimiter(),
): void {
  const deps = { records, limiter };
  app.post('/api/v1/email/unsubscribe/view', async (req, reply) => relay(req, reply, deps, 'GET'));
  app.post('/api/v1/email/unsubscribe', async (req, reply) => relay(req, reply, deps, 'POST'));
}
