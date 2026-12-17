import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import { CaseParams } from '../schemas/finish.js';
import type { CorrectionService } from '../services/corrections.js';
import { problem, problemWith } from './problem.js';

function send(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<unknown>) {
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(outcome.status).header('cache-control', 'no-store').send(outcome.value);
}

const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'unauthenticated', 'Sign in required');

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'case_not_found', 'Not found');

/**
 * Corrective returns (PV20). Case routes, so an accountant's acting session sends the delegated token (PV10) and the
 * client's own session their own; filing-service decides.
 */
export function registerCorrectionRoutes(
  app: FastifyInstance,
  corrections: CorrectionService,
): void {
  app.post('/api/v1/cases/:id/corrections', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, await corrections.start(req.auth.token, params.data.id));
  });

  app.get('/api/v1/cases/:id/correction', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, await corrections.state(req.auth.token, params.data.id));
  });
}
