import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { MemoryRateLimiter, type RateLimiter } from '../rateLimit.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf } from './firmContext.js';
import { invalid, passThrough, problem } from './problem.js';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ViewQuery = z.object({
  from: Day,
  to: Day,
  scope: z.enum(['firm', 'me']).optional(),
  layers: z
    .string()
    .regex(/^(meetings|deadlines|absences)(,(meetings|deadlines|absences))*$/)
    .optional(),
});
const IdParams = z.object({ id: uuid() });
const Attendee = z
  .object({ accountId: z.string().min(1).max(100), kind: z.enum(['member', 'contact']) })
  .strict();
const MeetingBody = z
  .object({
    title: z.string().min(1).max(200),
    start: z.string().max(40),
    end: z.string().max(40),
    timeZone: z.string().max(64).optional(),
    location: z.string().max(200).optional(),
    videoUrl: z.string().max(2000).optional(),
    clientId: uuid().optional(),
    attendees: z.array(Attendee).max(50).optional(),
    reminders: z.array(z.number().int().min(0).max(10080)).max(5).optional(),
  })
  .strict();
const ResponseBody = z.object({ response: z.enum(['accepted', 'declined', 'tentative']) }).strict();
const RsvpBody = z.object({ token: z.string().min(1).max(1024) }).strict();

const RSVP_LIMIT = 30;
const RSVP_WINDOW_SECONDS = 300;

/**
 * The firm calendar (AF16, flag `firm.calendar` in work-service): passed to work-service with the caller's token, which
 * decides who may read, book and change and answers 404 while the flag is off (the app then shows the plain planner).
 */
function workCall(
  records: RecordProxy,
  token: string,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
) {
  return passCall(records, 'work', token, {
    method,
    path,
    headers: {},
    ...(body === undefined ? {} : { body }),
  });
}

export function registerCalendarRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/calendar', async (req, reply) => {
    const query = ViewQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const params = new URLSearchParams({ from: query.data.from, to: query.data.to });
    if (query.data.scope) params.set('scope', query.data.scope);
    if (query.data.layers) params.set('layers', query.data.layers);
    return passThrough(
      req,
      reply,
      await workCall(records, callerOf(req).token, 'GET', `/v1/calendar?${params}`),
    );
  });

  app.post('/api/firm/v1/calendar/meetings', async (req, reply) => {
    const body = MeetingBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passThrough(
      req,
      reply,
      await workCall(records, callerOf(req).token, 'POST', '/v1/calendar/meetings', body.data),
    );
  });

  app.get('/api/firm/v1/calendar/meetings/:id', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    return passThrough(
      req,
      reply,
      await workCall(
        records,
        callerOf(req).token,
        'GET',
        `/v1/calendar/meetings/${params.data.id}`,
      ),
    );
  });

  app.put('/api/firm/v1/calendar/meetings/:id', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = MeetingBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passThrough(
      req,
      reply,
      await workCall(
        records,
        callerOf(req).token,
        'PUT',
        `/v1/calendar/meetings/${params.data.id}`,
        body.data,
      ),
    );
  });

  app.post('/api/firm/v1/calendar/meetings/:id/cancel', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    return passThrough(
      req,
      reply,
      await workCall(
        records,
        callerOf(req).token,
        'POST',
        `/v1/calendar/meetings/${params.data.id}/cancel`,
      ),
    );
  });

  app.post('/api/firm/v1/calendar/meetings/:id/response', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = ResponseBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passThrough(
      req,
      reply,
      await workCall(
        records,
        callerOf(req).token,
        'POST',
        `/v1/calendar/meetings/${params.data.id}/response`,
        body.data,
      ),
    );
  });
}

/**
 * `POST /api/v1/calendar/rsvp`: the one anonymous calendar route, the page of the accept and decline links mailed with an
 * invitation. The signed token in the body is the proof, so there is no session, no token upstream and no CSRF token;
 * calls are limited by address.
 */
export function registerCalendarLinkRoute(
  app: FastifyInstance,
  records: RecordProxy,
  limiter: RateLimiter = new MemoryRateLimiter(),
): void {
  app.post('/api/v1/calendar/rsvp', async (req, reply) => {
    const verdict = await limiter.hit('calendar-rsvp', req.ip, RSVP_LIMIT, RSVP_WINDOW_SECONDS);
    if (!verdict.allowed) {
      reply.header('retry-after', String(verdict.retryAfterSeconds));
      return problem(req, reply, 429, 'rate_limited', 'Too many tries');
    }
    const body = RsvpBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passThrough(
      req,
      reply,
      await workCall(records, '', 'POST', '/v1/calendar/rsvp', body.data),
    );
  });
}
