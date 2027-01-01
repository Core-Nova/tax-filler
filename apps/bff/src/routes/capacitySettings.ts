import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf } from './firmContext.js';
import { invalid, passThrough, problem } from './problem.js';

const MemberParams = z.object({ memberId: uuid() });
/** Hours of a week, 0 to 80 with at most two places; null (members only) takes a member's own hours away. */
const HoursBody = z.object({ weeklyHours: z.number().min(0).max(80).nullable() }).strict();

/**
 * Weekly working hours of the firm and its members (AF36, flag `firm.reports` in work-service): passed to work-service
 * with the caller's token. The service decides who may read (`report.read`) and set (`firm.manage`) and answers 404
 * while the flag is off. The planner's capacity per member and week follows these hours.
 */
export function registerCapacitySettingsRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/capacity/settings', async (req, reply) =>
    passThrough(
      req,
      reply,
      await passCall(records, 'work', callerOf(req).token, {
        method: 'GET',
        path: '/v1/capacity/settings',
        headers: {},
      }),
    ),
  );

  app.put('/api/firm/v1/capacity/settings/default', async (req, reply) => {
    const body = HoursBody.safeParse(req.body);
    if (!body.success || body.data.weeklyHours === null) return invalid(req, reply);
    return passThrough(
      req,
      reply,
      await passCall(records, 'work', callerOf(req).token, {
        method: 'PUT',
        path: '/v1/capacity/settings/default',
        body: body.data,
        headers: {},
      }),
    );
  });

  app.put('/api/firm/v1/capacity/settings/members/:memberId', async (req, reply) => {
    const params = MemberParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = HoursBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passThrough(
      req,
      reply,
      await passCall(records, 'work', callerOf(req).token, {
        method: 'PUT',
        path: `/v1/capacity/settings/members/${params.data.memberId}`,
        body: body.data,
        headers: {},
      }),
    );
  });
}
