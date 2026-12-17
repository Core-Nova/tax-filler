import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import { CompareParams, RestoreBody } from '../schemas/caseHistory.js';
import { CaseParams } from '../schemas/finish.js';
import type { CaseHistoryService } from '../services/caseHistory.js';
import { invalid, problem, problemWith } from './problem.js';

function send(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<unknown>) {
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(outcome.status).header('cache-control', 'no-store').send(outcome.value);
}

const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'unauthenticated', 'Sign in required');

const ifMatchOf = (req: FastifyRequest) =>
  typeof req.headers['if-match'] === 'string' ? req.headers['if-match'] : undefined;

/**
 * History, compare and restore (PV19). Case routes, so an accountant's acting session sends the delegated token (PV10)
 * and the client's own session their own; filing-service decides.
 */
export function registerCaseHistoryRoutes(app: FastifyInstance, history: CaseHistoryService): void {
  app.get('/api/v1/cases/:id/history', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    return send(req, reply, await history.history(req.auth.token, params.data.id));
  });

  app.get('/api/v1/cases/:id/versions/:from/compare/:to', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = CompareParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'version_not_found', 'Not found');
    const { id, from, to } = params.data;
    return send(req, reply, await history.compare(req.auth.token, id, from, to));
  });

  app.post('/api/v1/cases/:id/restore', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    const body = RestoreBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    const outcome = await history.restore(
      req.auth.token,
      params.data.id,
      body.data,
      ifMatchOf(req),
    );
    return send(req, reply, outcome);
  });
}
