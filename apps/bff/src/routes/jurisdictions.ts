import type { FastifyInstance } from 'fastify';
import type { JurisdictionsService } from '../services/jurisdictions.js';
import type { PackUiService } from '../services/packUi.js';
import { problem, problemWith } from './problem.js';

/**
 * `GET /api/v1/jurisdictions`: which countries and tax years the signed-in person may start a return in, and the
 * registry's default. Rule pack data from tax-engine, passed on unchanged.
 */
export function registerJurisdictionRoutes(
  app: FastifyInstance,
  jurisdictions: JurisdictionsService,
  packUi?: PackUiService,
): void {
  app.get('/api/v1/jurisdictions', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const outcome = await jurisdictions.list(req.auth.userId, req.auth.token);
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.code(200).send(outcome.value);
  });
  if (!packUi) return;
  /** `GET /api/v1/jurisdictions/:country/:year/ui`: the country wording of a pack's screens (CY18). */
  app.get<{ Params: { country: string; year: string } }>(
    '/api/v1/jurisdictions/:country/:year/ui',
    async (req, reply) => {
      if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
      const { country, year } = req.params;
      if (!/^[A-Z]{2}$/.test(country) || !/^\d{4}$/.test(year)) {
        return problem(req, reply, 404, 'jurisdiction_not_found', 'No such jurisdiction');
      }
      const outcome = await packUi.get(req.auth.token, country, Number(year));
      if (!outcome.ok) return problemWith(req, reply, outcome);
      return reply.code(200).send(outcome.value);
    },
  );
}
