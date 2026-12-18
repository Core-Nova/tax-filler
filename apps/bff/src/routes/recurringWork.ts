import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf } from './firmContext.js';
import { invalid, passThrough, upstreamFailure } from './problem.js';

/** `asOf`, an ISO day, is the only query a generation takes. */
const GenerateQuery = z.object({ asOf: z.string().date().optional() }).strict();

/**
 * Recurring work (AF08, flag `firm.recurring_work` in work-service): `POST /api/firm/v1/job-templates/generate` makes the
 * jobs of every active job template due within its lead days, with the due dates of the rule pack's compliance calendar.
 * Passed to work-service with the caller's token; the service decides (`firm.manage`) and answers 404 while the flag is
 * off. The job templates themselves are the record type `job-templates` of the generic record routes.
 */
export function registerRecurringWorkRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.post('/api/firm/v1/job-templates/generate', async (req, reply) => {
    const query = GenerateQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const path = query.data.asOf
      ? `/v1/job-templates/generate?asOf=${query.data.asOf}`
      : '/v1/job-templates/generate';
    try {
      const res = await passCall(records, 'work', callerOf(req).token, {
        method: 'POST',
        path,
        headers: {},
      });
      return passThrough(req, reply, res);
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
      return upstreamFailure(req, reply, e);
    }
  });
}
