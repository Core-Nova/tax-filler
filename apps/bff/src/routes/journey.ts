import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { JOURNEY_FLAG, NOTICES_FLAG } from '../models/journey.js';
import {
  ClientOnlyQuery,
  JourneyQuery,
  NewsConsentBody,
  NoticesQuery,
  PoaParams,
  PoaApproveBody,
} from '../schemas/journey.js';
import type { JourneyService } from '../services/journey.js';
import type { PortalOutcome } from '../services/portal.js';
import type { PortalNoticeService } from '../services/portalNotices.js';
import type { UpstreamResponse } from '../upstream.js';
import { clientOr, portalCallerOf } from './portalContext.js';
import { addressHash } from './portalProposals.js';
import { withoutFirmHold } from '../services/firmHold.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

export interface JourneyDeps {
  journey: JourneyService;
  notices: PortalNoticeService;
}

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** The flag for the caller; off (or not a portal caller) the route does not exist for them: true when answered 404. */
async function off(
  req: FastifyRequest,
  reply: FastifyReply,
  deps: JourneyDeps,
  flag: string,
): Promise<boolean> {
  const on =
    req.portal !== undefined &&
    req.auth !== undefined &&
    (await deps.journey.enabled(flag, req.auth.userId, req.auth.roles));
  if (!on) await notFound(req, reply);
  return !on;
}

async function relayed(
  req: FastifyRequest,
  reply: FastifyReply,
  call: () => Promise<UpstreamResponse>,
) {
  try {
    reply.header('cache-control', 'no-store');
    return await passThrough(req, reply, await call());
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'journey upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

async function composed<T>(
  req: FastifyRequest,
  reply: FastifyReply,
  call: () => Promise<PortalOutcome<T>>,
) {
  try {
    const outcome = await call();
    if (!outcome.ok) return await passThrough(req, reply, outcome.response);
    return await reply.code(200).header('cache-control', 'no-store').send(outcome.value);
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'journey upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

function registerJourneyRead(app: FastifyInstance, deps: JourneyDeps) {
  app.get('/api/portal/v1/journey', async (req, reply) => {
    const query = JourneyQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    if (await off(req, reply, deps, JOURNEY_FLAG)) return reply;
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const roles = req.auth?.roles ?? [];
    return composed(req, reply, async () => ({
      ok: true,
      value: await deps.journey.journey(portalCallerOf(req), {
        clientId,
        year: query.data.year,
        roles,
      }),
    }));
  });
}

function registerPoaRoutes(app: FastifyInstance, deps: JourneyDeps) {
  app.get('/api/portal/v1/poas', async (req, reply) => {
    const query = ClientOnlyQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    if (await off(req, reply, deps, JOURNEY_FLAG)) return reply;
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return relayed(req, reply, () => deps.journey.poas(portalCallerOf(req), clientId));
  });

  app.post('/api/portal/v1/poas/:id/approve', async (req, reply) => {
    const params = PoaParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = PoaApproveBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await off(req, reply, deps, JOURNEY_FLAG)) return reply;
    const approval = { ...body.data, ipHash: addressHash(params.data.id, req.ip) };
    return relayed(req, reply, async () =>
      withoutFirmHold(await deps.journey.approvePoa(portalCallerOf(req), params.data.id, approval)),
    );
  });

  app.post('/api/portal/v1/poas/:id/withdraw', async (req, reply) => {
    const params = PoaParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    if (await off(req, reply, deps, JOURNEY_FLAG)) return reply;
    return relayed(req, reply, () => deps.journey.withdrawPoa(portalCallerOf(req), params.data.id));
  });

  app.get('/api/portal/v1/poas/:id/copy', async (req, reply) => {
    const params = PoaParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    if (await off(req, reply, deps, JOURNEY_FLAG)) return reply;
    return relayed(req, reply, () => deps.journey.poaCopy(portalCallerOf(req), params.data.id));
  });
}

/** Her consent to the firm's news: practice-service decides it under its own flag `portal.self_signup` (off: 404). */
function registerNewsConsent(app: FastifyInstance, deps: JourneyDeps) {
  app.get('/api/portal/v1/news-consent', async (req, reply) => {
    const query = ClientOnlyQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return relayed(req, reply, () => deps.journey.newsConsent(portalCallerOf(req), clientId));
  });

  app.put('/api/portal/v1/news-consent', async (req, reply) => {
    const query = ClientOnlyQuery.safeParse(req.query);
    const body = NewsConsentBody.safeParse(req.body);
    if (!query.success || !body.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return relayed(req, reply, () =>
      deps.journey.decideNewsConsent(portalCallerOf(req), clientId, body.data.decision),
    );
  });
}

function registerNotices(app: FastifyInstance, deps: JourneyDeps) {
  app.get('/api/portal/v1/notifications', async (req, reply) => {
    const query = NoticesQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    if (await off(req, reply, deps, NOTICES_FLAG)) return reply;
    return composed(req, reply, () => deps.notices.sent(portalCallerOf(req), query.data));
  });

  app.post('/api/portal/v1/notifications/:id/read', async (req, reply) => {
    const params = PoaParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    if (await off(req, reply, deps, NOTICES_FLAG)) return reply;
    return relayed(req, reply, () => deps.notices.markRead(portalCallerOf(req), params.data.id));
  });

  app.get('/api/portal/v1/notifications/catalogue', async (req, reply) => {
    if (await off(req, reply, deps, NOTICES_FLAG)) return reply;
    return relayed(req, reply, () => deps.notices.catalogue(portalCallerOf(req)));
  });
}

/**
 * The individual client's journey in the portal (AF59, AF61): the stepper and its first task, her powers of attorney and
 * their approval (flag `portal.journey`), her consent to the firm's news, and the Notifications page (flag
 * `portal.notices_page`). Register after the portal gate.
 */
export function registerJourneyRoutes(app: FastifyInstance, deps: JourneyDeps): void {
  registerJourneyRead(app, deps);
  registerPoaRoutes(app, deps);
  registerNewsConsent(app, deps);
  registerNotices(app, deps);
}
