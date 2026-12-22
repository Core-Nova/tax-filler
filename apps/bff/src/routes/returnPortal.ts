import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { RETURN_DOCUMENTS_FLAG, RETURN_SUMMARY_FLAG } from '../models/returnDocs.js';
import { IfMatch } from '../schemas/firm.js';
import {
  AskBody,
  DontHaveBody,
  LaterBody,
  LineParams,
  PaidBody,
  ReturnQuery,
} from '../schemas/returnPortal.js';
import type { FlagCheck } from '../services/journey.js';
import type { PortalOutcome } from '../services/portal.js';
import type { LineMove, ReturnPortalService } from '../services/returnPortal.js';
import type { UpstreamResponse } from '../upstream.js';
import { clientOr, portalCallerOf } from './portalContext.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

export interface ReturnPortalDeps {
  returns: ReturnPortalService;
  enabled: FlagCheck;
}

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** The flag for the portal caller; off (or no portal caller) the route does not exist: true when answered 404. */
async function off(
  req: FastifyRequest,
  reply: FastifyReply,
  deps: ReturnPortalDeps,
  flag: string,
): Promise<boolean> {
  const on =
    req.portal !== undefined &&
    req.auth !== undefined &&
    (await deps.enabled(flag, req.auth.userId, req.auth.roles));
  if (!on) await notFound(req, reply);
  return !on;
}

/** `If-Match` when sent; `false` when it is malformed (400). */
function ifMatchOf(req: FastifyRequest): string | undefined | false {
  const header = req.headers['if-match'];
  if (header === undefined) return undefined;
  const parsed = IfMatch.safeParse(header);
  return parsed.success ? parsed.data : false;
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
    req.log.warn({ err: (e as Error).name }, 'return upstream call failed');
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
    req.log.warn({ err: (e as Error).name }, 'return upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

const LINE_MOVES: {
  move: LineMove;
  body: (raw: unknown) => { success: boolean; data?: unknown };
}[] = [
  { move: 'dont-have', body: (raw) => DontHaveBody.safeParse(raw ?? {}) },
  { move: 'later', body: (raw) => LaterBody.safeParse(raw) },
  { move: 'reopen', body: () => ({ success: true }) },
];

/** AF58 (flag `portal.return_documents`): the return's document list and her moves on a line. */
function registerDocumentRoutes(app: FastifyInstance, deps: ReturnPortalDeps) {
  app.get('/api/portal/v1/return/documents', async (req, reply) => {
    const query = ReturnQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    if (await off(req, reply, deps, RETURN_DOCUMENTS_FLAG)) return reply;
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return composed(req, reply, () => deps.returns.documents(portalCallerOf(req), clientId));
  });

  for (const { move, body: parse } of LINE_MOVES) {
    app.post(`/api/portal/v1/requests/:id/items/:itemId/${move}`, async (req, reply) => {
      const params = LineParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const body = parse(req.body);
      const ifMatch = ifMatchOf(req);
      if (!body.success || ifMatch === false) return invalid(req, reply);
      if (await off(req, reply, deps, RETURN_DOCUMENTS_FLAG)) return reply;
      const target = { requestId: params.data.id, itemId: params.data.itemId };
      const sent = body.data as Record<string, unknown> | undefined;
      return relayed(req, reply, () =>
        deps.returns.moveLine(portalCallerOf(req), target, { kind: move, body: sent, ifMatch }),
      );
    });
  }

  app.post('/api/portal/v1/requests/:id/items/:itemId/ask', async (req, reply) => {
    const params = LineParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AskBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await off(req, reply, deps, RETURN_DOCUMENTS_FLAG)) return reply;
    const target = { requestId: params.data.id, itemId: params.data.itemId };
    return relayed(req, reply, () => deps.returns.ask(portalCallerOf(req), target, body.data.body));
  });
}

/** AF60 (flag `portal.return_summary`): the return, her approval, a question and her "paid" note. */
function registerReturnRoutes(app: FastifyInstance, deps: ReturnPortalDeps) {
  app.get('/api/portal/v1/return', async (req, reply) => {
    const query = ReturnQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    if (await off(req, reply, deps, RETURN_SUMMARY_FLAG)) return reply;
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return composed(req, reply, () =>
      deps.returns.view(portalCallerOf(req), clientId, query.data.year),
    );
  });

  app.post('/api/portal/v1/return/approve', async (req, reply) => {
    const query = ReturnQuery.safeParse(req.query);
    const ifMatch = ifMatchOf(req);
    if (!query.success || ifMatch === false) return invalid(req, reply);
    if (await off(req, reply, deps, RETURN_SUMMARY_FLAG)) return reply;
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const target = { clientId, year: query.data.year, ifMatch };
    return relayed(req, reply, () => deps.returns.approve(portalCallerOf(req), target));
  });

  app.post('/api/portal/v1/return/question', async (req, reply) => {
    const query = ReturnQuery.safeParse(req.query);
    const body = AskBody.safeParse(req.body);
    if (!query.success || !body.success) return invalid(req, reply);
    if (await off(req, reply, deps, RETURN_SUMMARY_FLAG)) return reply;
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const target = { clientId, year: query.data.year };
    return relayed(req, reply, () =>
      deps.returns.question(portalCallerOf(req), target, body.data.body),
    );
  });

  app.post('/api/portal/v1/return/paid', async (req, reply) => {
    const query = ReturnQuery.safeParse(req.query);
    const body = PaidBody.safeParse(req.body);
    if (!query.success || !body.success) return invalid(req, reply);
    if (await off(req, reply, deps, RETURN_SUMMARY_FLAG)) return reply;
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const target = { clientId, year: query.data.year };
    return relayed(req, reply, () =>
      deps.returns.paid(portalCallerOf(req), target, body.data.paidOn),
    );
  });
}

/**
 * Her return in the portal (AF58, AF60): the document list with her moves and "Ask about this" (flag
 * `portal.return_documents`), and the return with approval, question and "paid" note (flag `portal.return_summary`).
 * Register after the portal gate.
 */
export function registerReturnPortalRoutes(app: FastifyInstance, deps: ReturnPortalDeps): void {
  registerDocumentRoutes(app, deps);
  registerReturnRoutes(app, deps);
}
