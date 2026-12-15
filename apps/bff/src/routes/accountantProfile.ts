import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import { AccountantApplicationBody } from '../schemas/accountant.js';
import type { AccountantProfileService } from '../services/accountants.js';
import { invalid, problem, problemWith } from './problem.js';

function send<T>(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<T>) {
  reply.header('cache-control', 'no-store');
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(outcome.status).send(outcome.value);
}

/**
 * `/api/v1/accountant/profile` (N01): the signed-in person asks to be verified as an accountant and sees where it
 * stands. Identity decides (owner in person); nothing typed here is logged.
 */
export function registerAccountantProfileRoutes(
  app: FastifyInstance,
  profiles: AccountantProfileService,
): void {
  app.get('/api/v1/accountant/profile', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await profiles.get(req.auth.token));
  });

  app.post('/api/v1/accountant/profile', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = AccountantApplicationBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const registrationNumber = body.data.registrationNumber?.trim() || null;
    return send(
      req,
      reply,
      await profiles.submit(req.auth.token, {
        displayName: body.data.displayName,
        registrationNumber,
      }),
    );
  });
}
