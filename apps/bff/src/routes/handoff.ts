import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RateLimiter } from '../rateLimit.js';
import { CaseParams } from '../schemas/finish.js';
import type { HandoffService } from '../services/handoff.js';
import { invalid, problem, problemWith } from './problem.js';

export interface HandoffDeps {
  handoff: HandoffService;
  limiter: RateLimiter;
  limit: number;
  windowSeconds: number;
}

const RedeemBody = z.object({ code: z.string().min(1).max(200) }).strict();

const tooMany = async (deps: HandoffDeps, userId: string, name: string) =>
  !(await deps.limiter.hit(name, userId, deps.limit, deps.windowSeconds)).allowed;

/**
 * Desktop-to-phone hand-off of a document upload (flag `documents.qr_handoff`): `POST /api/v1/cases/{id}/handoff`
 * creates a single-use code for a case of the caller, `POST /api/v1/handoff/redeem` trades it for the case id.
 * The code travels in a body or in the link the QR code carries, and is never logged.
 */
export function registerHandoffRoutes(app: FastifyInstance, deps: HandoffDeps): void {
  app.post('/api/v1/cases/:id/handoff', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    if (await tooMany(deps, req.auth.userId, 'handoff-create'))
      return problem(req, reply, 429, 'rate_limited', 'Please wait a moment');
    const { userId, roles, token } = req.auth;
    const outcome = await deps.handoff.create({ userId, roles, token }, params.data.id);
    reply.header('cache-control', 'no-store');
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(201).send(outcome.value);
  });

  app.post('/api/v1/handoff/redeem', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = RedeemBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    if (await tooMany(deps, req.auth.userId, 'handoff-redeem'))
      return problem(req, reply, 429, 'rate_limited', 'Please wait a moment');
    const outcome = await deps.handoff.redeem(req.auth, body.data.code);
    reply.header('cache-control', 'no-store');
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.send(outcome.value);
  });
}
