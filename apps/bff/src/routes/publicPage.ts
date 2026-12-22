import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { consentChannel } from '../models/account.js';
import { PAGE_MAX_AGE, PAGE_READS, SIGNUPS_PER_ADDRESS } from '../models/publicPage.js';
import type { RateLimiter } from '../rateLimit.js';
import { FirmIdParams, JoinBody, SignUpBody, SlugParams } from '../schemas/publicPage.js';
import type { PublicPageService } from '../services/publicPage.js';
import type { UpstreamResponse } from '../upstream.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

export interface PublicPageDeps {
  pages: PublicPageService;
  limiter: RateLimiter;
}

type Limit = { name: string; limit: number; windowSeconds: number };

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** Too many calls from this browser address: 429 `rate_limited` with `retry-after`; true when answered. */
async function overLimit(
  deps: PublicPageDeps,
  req: FastifyRequest,
  reply: FastifyReply,
  limit: Limit,
): Promise<boolean> {
  const verdict = await deps.limiter.hit(limit.name, req.ip, limit.limit, limit.windowSeconds);
  if (verdict.allowed) return false;
  reply.header('retry-after', String(verdict.retryAfterSeconds));
  await problem(req, reply, 429, 'rate_limited', 'Too many requests, please wait');
  return true;
}

/** Runs the call and relays its answer; a call that fails is logged by its error name only (never the form). */
async function relayed(
  req: FastifyRequest,
  reply: FastifyReply,
  call: () => Promise<UpstreamResponse>,
) {
  try {
    return await passThrough(req, reply, await call());
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'public page upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

/** The firm's page address by its id (identity's join link): the same limit and caching as the page read. */
function registerSlugRead(app: FastifyInstance, deps: PublicPageDeps) {
  app.get('/api/v1/firms/by-id/:firmId', async (req, reply) => {
    const params = FirmIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    if (await overLimit(deps, req, reply, PAGE_READS)) return reply;
    try {
      const outcome = await deps.pages.slugOf(params.data.firmId);
      if (!outcome.ok) return await passThrough(req, reply, outcome.response);
      return await reply
        .code(200)
        .header('cache-control', `public, max-age=${String(PAGE_MAX_AGE)}`)
        .send(outcome.value);
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'public page upstream call failed');
      return upstreamFailure(req, reply, e);
    }
  });
}

function registerPageRead(app: FastifyInstance, deps: PublicPageDeps) {
  app.get('/api/v1/firms/:slug', async (req, reply) => {
    const params = SlugParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    if (await overLimit(deps, req, reply, PAGE_READS)) return reply;
    try {
      const outcome = await deps.pages.page(params.data.slug);
      if (!outcome.ok) return await passThrough(req, reply, outcome.response);
      return await reply
        .code(200)
        .header('cache-control', `public, max-age=${String(PAGE_MAX_AGE)}`)
        .send(outcome.value);
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'public page upstream call failed');
      return upstreamFailure(req, reply, e);
    }
  });
}

function registerSignUp(app: FastifyInstance, deps: PublicPageDeps) {
  app.post('/api/v1/firms/:slug/sign-up', async (req, reply) => {
    const params = SlugParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = SignUpBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await overLimit(deps, req, reply, SIGNUPS_PER_ADDRESS)) return reply;
    const channel = consentChannel(req.headers['x-client-platform']);
    return relayed(req, reply, () =>
      deps.pages.signUp(params.data.slug, body.data, { clientIp: req.ip, channel }),
    );
  });

  app.post('/api/v1/firms/:slug/join', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = SlugParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = JoinBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    const { token } = req.auth;
    return relayed(req, reply, () =>
      deps.pages.join(token, params.data.slug, body.data.newsConsent),
    );
  });
}

/**
 * A firm's public page (AF56, bff.yaml): the page without a session (rate limited per browser address, cacheable, no
 * client data), the sign-up from it (anonymous, CSRF-exempt: no session to ride on) and joining from it when signed in.
 */
export function registerPublicPageRoutes(app: FastifyInstance, deps: PublicPageDeps): void {
  registerPageRead(app, deps);
  registerSlugRead(app, deps);
  registerSignUp(app, deps);
}
