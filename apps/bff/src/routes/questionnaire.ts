import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { IfMatch } from '../schemas/firm.js';
import {
  AnswerBody,
  AnswerParams,
  ClientParams,
  InterviewQuery,
  QuestionKey,
  QuestionnaireQuery,
  StartBody,
} from '../schemas/questionnaire.js';
import type { PortalOutcome } from '../services/portal.js';
import type { Her, QuestionnaireService } from '../services/questionnaire.js';
import type { UpstreamResponse } from '../upstream.js';
import { callerOf } from './firmContext.js';
import { clientOr, portalCallerOf } from './portalContext.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** Flag `portal.questionnaire` for the caller; off (or no session) the routes do not exist for them. */
async function flagOn(req: FastifyRequest, service: QuestionnaireService): Promise<boolean> {
  if (!req.auth) return false;
  return service.enabled(req.auth.userId, req.auth.roles);
}

/** Runs the call and relays its answer as the service gave it (problems with their own members, `reason` too). */
async function relayed(
  req: FastifyRequest,
  reply: FastifyReply,
  call: () => Promise<UpstreamResponse>,
) {
  try {
    reply.header('cache-control', 'no-store');
    return await passThrough(req, reply, await call());
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'questionnaire upstream call failed');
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
    req.log.warn({ err: (e as Error).name }, 'questionnaire upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

/**
 * The portal caller as the questionnaire needs her (her token, the firm of her token, her client group), or undefined
 * when the problem was already answered (flag off, no portal gate, client not hers or not chosen).
 */
async function herOr(
  req: FastifyRequest,
  reply: FastifyReply,
  service: QuestionnaireService,
  client: string | undefined,
): Promise<Her | undefined> {
  if (!req.portal || !(await flagOn(req, service))) {
    notFound(req, reply);
    return undefined;
  }
  const clientId = clientOr(req, reply, client);
  if (!clientId) return undefined;
  const caller = portalCallerOf(req);
  return { token: caller.token, firmId: caller.claims.firmId, clientId };
}

function registerPortalReads(app: FastifyInstance, service: QuestionnaireService) {
  app.get('/api/portal/v1/return/progress', async (req, reply) => {
    const query = QuestionnaireQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const her = await herOr(req, reply, service, query.data.client);
    if (!her) return reply;
    return composed(req, reply, () => service.progress(her, query.data.year));
  });

  app.get('/api/portal/v1/return/review', async (req, reply) => {
    const query = QuestionnaireQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const her = await herOr(req, reply, service, query.data.client);
    if (!her) return reply;
    return composed(req, reply, () => service.review(her, query.data.year));
  });

  app.get('/api/portal/v1/return/interview', async (req, reply) => {
    const query = InterviewQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const her = await herOr(req, reply, service, query.data.client);
    if (!her) return reply;
    const at = QuestionKey.safeParse(query.data.at);
    return relayed(req, reply, () =>
      service.interview(her, query.data.year, at.success ? at.data : undefined),
    );
  });
}

function registerPortalWrites(app: FastifyInstance, service: QuestionnaireService) {
  app.post('/api/portal/v1/return/start', async (req, reply) => {
    const query = QuestionnaireQuery.safeParse(req.query);
    const body = StartBody.safeParse(req.body ?? {});
    if (!query.success || !body.success) return invalid(req, reply);
    const her = await herOr(req, reply, service, query.data.client);
    if (!her) return reply;
    return relayed(req, reply, () => service.start(her, body.data));
  });

  app.put('/api/portal/v1/return/answers/:key', async (req, reply) => {
    const params = AnswerParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = QuestionnaireQuery.safeParse(req.query);
    const body = AnswerBody.safeParse(req.body ?? {});
    const ifMatchHeader = req.headers['if-match'];
    const ifMatch = ifMatchHeader === undefined ? undefined : IfMatch.safeParse(ifMatchHeader);
    if (!query.success || !body.success || ifMatch?.success === false) return invalid(req, reply);
    const her = await herOr(req, reply, service, query.data.client);
    if (!her) return reply;
    const target = { year: query.data.year, key: params.data.key, ifMatch: ifMatch?.data };
    return relayed(req, reply, () => service.answer(her, target, body.data.value));
  });

  app.post('/api/portal/v1/return/submit', async (req, reply) => {
    const query = QuestionnaireQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const her = await herOr(req, reply, service, query.data.client);
    if (!her) return reply;
    return relayed(req, reply, () => service.submit(her, query.data.year));
  });
}

function registerFirmRead(app: FastifyInstance, service: QuestionnaireService) {
  app.get('/api/firm/v1/clients/:id/questionnaire', async (req, reply) => {
    const params = ClientParams.safeParse(req.params);
    if (!params.success || !req.firm || !(await flagOn(req, service))) return notFound(req, reply);
    const caller = callerOf(req);
    const member = { token: caller.token, firmId: caller.claims.firmId };
    return composed(req, reply, () => service.forFirm(member, params.data.id));
  });
}

/**
 * The questionnaire of a firm's private client (AF57, flag `portal.questionnaire`): her portal routes under
 * `/api/portal/v1/return/` and the firm's read on the client page. Register after the firm and portal gates.
 */
export function registerQuestionnaireRoutes(
  app: FastifyInstance,
  service: QuestionnaireService,
): void {
  registerPortalReads(app, service);
  registerPortalWrites(app, service);
  registerFirmRead(app, service);
}
