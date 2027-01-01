import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf } from './firmContext.js';
import { invalid, passThrough, upstreamFailure } from './problem.js';

/** An ISO week as the contract writes it, `2026-W51`; work-service checks that the week exists in its year. */
const WeekQuery = z.object({ week: z.string().regex(/^\d{4}-W\d{2}$/) }).strict();
const MoveBody = z.object({ kind: z.enum(['job', 'task']), id: uuid(), memberId: uuid() }).strict();

/**
 * The planner's week and the move of work between members (AF36, flag `firm.reports` in work-service): passed to
 * work-service with the caller's token. The service decides who may read (`report.read`) and move (`firm.manage`),
 * applies the rules of the record and answers 404 while the flag is off.
 */
export function registerPlannerRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/planner/week', async (req, reply) => {
    const query = WeekQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    try {
      const res = await passCall(records, 'work', callerOf(req).token, {
        method: 'GET',
        path: `/v1/planner/week?week=${query.data.week}`,
        headers: {},
      });
      return passThrough(req, reply, res);
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
      return upstreamFailure(req, reply, e);
    }
  });

  app.post('/api/firm/v1/planner/moves', async (req, reply) => {
    const body = MoveBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    try {
      const res = await passCall(records, 'work', callerOf(req).token, {
        method: 'POST',
        path: '/v1/planner/moves',
        body: body.data,
        headers: {},
      });
      return passThrough(req, reply, res);
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
      return upstreamFailure(req, reply, e);
    }
  });
}
