import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { uuid, wholeNumber } from '../schemas/formats.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf } from './firmContext.js';
import { invalid, passThrough, problem } from './problem.js';

const MemberParams = z.object({ memberId: uuid() });
const ServiceParams = z.object({ serviceKey: z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/) });
const StartBody = z
  .object({
    jobId: uuid().optional(),
    taskId: uuid().optional(),
    billable: z.boolean().optional(),
  })
  .strict();
const StopBody = z.object({ note: z.string().max(200).optional() }).strict();
const RoundingBody = z.object({ minutes: wholeNumber(), mode: z.enum(['up', 'nearest']) }).strict();
/** A rate per hour with at most two places; null takes it away. work-service decides the range and who may set it. */
const Rate = z.number().min(0).max(10000).nullable().optional();
const MemberRatesBody = z.object({ billableRate: Rate, costRate: Rate }).strict();
const ServiceRatesBody = z
  .object({ billableRate: Rate, billable: z.boolean().nullable().optional() })
  .strict();

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** A call to work-service with the signed-in member's token. */
const callOf =
  (records: RecordProxy) => (req: FastifyRequest, method: Method, path: string, body?: unknown) =>
    passCall(records, 'work', callerOf(req).token, {
      method,
      path,
      ...(body === undefined ? {} : { body }),
      headers: {},
    });

/**
 * Time tracking (AF24, flag `firm.time_tracking` in work-service): the member's timer and the firm's rounding and rates,
 * passed to work-service with the caller's token. The service decides who may do what (`time.submit` for the timer, `job.read` to
 * read the settings, `firm.manage` to set them and to read cost rates, which it leaves out of the answer for anyone else)
 * and answers 404 while the flag is off. Nothing about a rate is kept or logged here.
 */
export function registerTimeTrackingRoutes(app: FastifyInstance, records: RecordProxy): void {
  const call = callOf(records);

  app.get('/api/firm/v1/timer', async (req, reply) =>
    passThrough(req, reply, await call(req, 'GET', '/v1/timer')),
  );

  app.post('/api/firm/v1/timer/start', async (req, reply) => {
    const body = StartBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    return passThrough(req, reply, await call(req, 'POST', '/v1/timer/start', body.data));
  });

  for (const action of ['pause', 'resume'] as const) {
    app.post(`/api/firm/v1/timer/${action}`, async (req, reply) =>
      passThrough(req, reply, await call(req, 'POST', `/v1/timer/${action}`)),
    );
  }

  app.post('/api/firm/v1/timer/stop', async (req, reply) => {
    const body = StopBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    return passThrough(req, reply, await call(req, 'POST', '/v1/timer/stop', body.data));
  });

  app.delete('/api/firm/v1/timer', async (req, reply) =>
    passThrough(req, reply, await call(req, 'DELETE', '/v1/timer')),
  );

  app.get('/api/firm/v1/time-settings', async (req, reply) =>
    passThrough(req, reply, await call(req, 'GET', '/v1/time-settings')),
  );

  app.put('/api/firm/v1/time-settings/rounding', async (req, reply) => {
    const body = RoundingBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passThrough(req, reply, await call(req, 'PUT', '/v1/time-settings/rounding', body.data));
  });

  app.put('/api/firm/v1/time-settings/members/:memberId', async (req, reply) => {
    const params = MemberParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = MemberRatesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = `/v1/time-settings/members/${params.data.memberId}`;
    return passThrough(req, reply, await call(req, 'PUT', path, body.data));
  });

  app.put('/api/firm/v1/time-settings/services/:serviceKey', async (req, reply) => {
    const params = ServiceParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = ServiceRatesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = `/v1/time-settings/services/${params.data.serviceKey}`;
    return passThrough(req, reply, await call(req, 'PUT', path, body.data));
  });
}
