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
    const application = applicationOf(req.body);
    if (!application) return invalid(req, reply);
    return send(req, reply, await profiles.submit(req.auth.token, application));
  });

  registerTierRoutes(app, profiles);
}

/** The trimmed application, or undefined when the body is not one (an empty registration number is sent as null). */
function applicationOf(raw: unknown) {
  const body = AccountantApplicationBody.safeParse(raw);
  if (!body.success) return undefined;
  return {
    displayName: body.data.displayName,
    registrationNumber: body.data.registrationNumber?.trim() || null,
  };
}

/**
 * `/api/v1/me/tier` (AC02): the account tier (`personal`, `accountant`), the upgrade request (the accountant profile,
 * verified by staff) and the way back to personal. Changing requests need the CSRF header on a cookie session (the
 * global check in app.ts); identity decides every rule.
 */
function registerTierRoutes(app: FastifyInstance, profiles: AccountantProfileService): void {
  app.get('/api/v1/me/tier', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await profiles.tier(req.auth.token));
  });

  app.post('/api/v1/me/tier/upgrade', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const application = applicationOf(req.body);
    if (!application) return invalid(req, reply);
    return send(req, reply, await profiles.upgrade(req.auth.token, application));
  });

  app.post('/api/v1/me/tier/downgrade', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await profiles.downgrade(req.auth.token));
  });
}
