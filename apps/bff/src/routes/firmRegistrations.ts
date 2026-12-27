import type { FastifyInstance } from 'fastify';
import { FollowUpsBody, RecordIdParams } from '../schemas/firmCatalogue.js';
import { passCall, type RecordProxy, withLabels } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

/**
 * Registrations and certificates (TX19, flag `firm.registrations` in work-service: off, 404). The records themselves are
 * the record type `registrations` of the generic routes; here are the country's kinds and the jobs after an entry.
 */
export function registerFirmRegistrationRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/registration-types', async (req, reply) =>
    upstreamOr502(req, reply, () =>
      passCall(records, 'work', callerOf(req).token, {
        method: 'GET',
        path: '/v1/registration-types',
        headers: {},
      }),
    ),
  );

  app.post('/api/firm/v1/registrations/:id/follow-ups', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = FollowUpsBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    const { token, language } = callerOf(req);
    return upstreamOr502(req, reply, async () => {
      const res = await passCall(records, 'work', token, {
        method: 'POST',
        path: `/v1/registrations/${params.data.id}/follow-ups`,
        body: body.data,
        headers: {},
      });
      if (res.status >= 300) return res;
      return { ...res, body: withLabels(res.body, 'registrations', language) };
    });
  });
}
