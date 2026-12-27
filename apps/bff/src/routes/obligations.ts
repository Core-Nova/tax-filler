import type { FastifyInstance } from 'fastify';
import { ObligationsBody, ObligationsPath } from '../schemas/obligations.js';
import type { ObligationsService } from '../services/obligations.js';
import { invalid, problem, problemWith } from './problem.js';

/** An address that names no country or year is no jurisdiction: 404, tax-engine is not asked. */
const NO_JURISDICTION = [404, 'jurisdiction_not_found', 'No such jurisdiction'] as const;

/**
 * "My obligations" (TX20), relays of tax-engine with the person's own token: the questions of the short profile and the
 * obligations from the answers. The answers are personal data: they go through in the body, nothing is stored or logged,
 * and the answer is `no-store`. The flag `portal.obligations` is tax-engine's to read: off, both are its 404 `not_found`.
 */
export function registerObligationRoutes(app: FastifyInstance, service: ObligationsService): void {
  app.get('/api/v1/jurisdictions/:country/:year/obligation-questions', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const pack = ObligationsPath.safeParse(req.params);
    if (!pack.success) return problem(req, reply, ...NO_JURISDICTION);
    const outcome = await service.questions(req.auth.token, pack.data);
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(200).send(outcome.value);
  });

  app.post('/api/v1/jurisdictions/:country/:year/obligations', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const pack = ObligationsPath.safeParse(req.params);
    if (!pack.success) return problem(req, reply, ...NO_JURISDICTION);
    const body = ObligationsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const outcome = await service.obligations(req.auth.token, pack.data, body.data);
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(200).send(outcome.value);
  });
}
