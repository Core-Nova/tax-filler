import type { FastifyInstance } from 'fastify';
import { AdvanceTaxBody } from '../schemas/advanceTax.js';
import { ObligationsPath as PackPath } from '../schemas/obligations.js';
import type { AdvanceTaxService } from '../services/advanceTax.js';
import { invalid, problem, problemWith } from './problem.js';

/** An address that names no country or year is no jurisdiction: 404, tax-engine is not asked. */
const NO_JURISDICTION = [404, 'jurisdiction_not_found', 'No such jurisdiction'] as const;

/**
 * The quarterly advance tax of a person (TX23), relays of tax-engine with the person's own token: what the form asks and the
 * computation. The amounts are personal data: they go through in the body, nothing is stored or logged, and the answer is
 * `no-store`. The flag `portal.advance_tax` is tax-engine's to read: off, both are its 404 `not_found`.
 */
export function registerAdvanceTaxRoutes(app: FastifyInstance, service: AdvanceTaxService): void {
  app.get('/api/v1/jurisdictions/:country/:year/advance-tax/layout', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const pack = PackPath.safeParse(req.params);
    if (!pack.success) return problem(req, reply, ...NO_JURISDICTION);
    const outcome = await service.layout(req.auth.token, pack.data);
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(200).send(outcome.value);
  });

  app.post('/api/v1/jurisdictions/:country/:year/advance-tax', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const pack = PackPath.safeParse(req.params);
    if (!pack.success) return problem(req, reply, ...NO_JURISDICTION);
    const body = AdvanceTaxBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const outcome = await service.compute(req.auth.token, pack.data, body.data);
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(200).send(outcome.value);
  });
}
