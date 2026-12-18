import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { chooseClient, type PortalService } from '../services/portal.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { portalCallerOf } from './portalContext.js';
import { invalid, passThrough, problem } from './problem.js';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Instant = z.string().min(20).max(40);
const Member = z.string().min(1).max(64);
const Settings = z
  .object({
    slotMinutes: z.number().int().min(10).max(240),
    bufferMinutes: z.number().int().min(0).max(120),
    horizonWeeks: z.number().int().min(1).max(12),
    noticeHours: z.number().int().min(0).max(168),
    cancelHours: z.number().int().min(0).max(168),
  })
  .strict();
const Interval = z
  .object({
    weekday: z.number().int().min(1).max(7),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .strict();
const Hours = z.object({ intervals: z.array(Interval).max(28) }).strict();
const MemberParams = z.object({ memberId: Member });
const IdParams = z.object({ id: z.string().uuid() });
const SlotsQuery = z
  .object({ client: z.string().uuid().optional(), from: Day.optional(), to: Day.optional() })
  .strict();
const ListQuery = z.object({ client: z.string().uuid().optional() }).strict();
const BookBody = z
  .object({
    client: z.string().uuid().optional(),
    memberId: Member,
    start: Instant,
    topic: z.string().trim().max(80).optional(),
  })
  .strict();
const MoveBody = z.object({ memberId: Member, start: Instant }).strict();

function work(
  records: RecordProxy,
  req: FastifyRequest,
  method: 'GET' | 'PUT',
  path: string,
  body?: unknown,
) {
  return passCall(records, 'work', callerOf(req).token, {
    method,
    path,
    headers: {},
    ...(body === undefined ? {} : { body }),
  });
}

/**
 * The firm's side of the client booking link (AF17, flags `firm.booking` and `firm.calendar` in work-service): the rules
 * and everybody's hours, the rules set by a partner and a member's own hours (a partner's anyone's). Passed to work-service
 * with the caller's token, which decides and answers 404 while the flags are off.
 */
export function registerBookingRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/booking/settings', async (req, reply) =>
    passThrough(req, reply, await work(records, req, 'GET', '/v1/booking/settings')),
  );

  app.put('/api/firm/v1/booking/settings', async (req, reply) => {
    const body = Settings.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passThrough(
      req,
      reply,
      await work(records, req, 'PUT', '/v1/booking/settings', body.data),
    );
  });

  app.put('/api/firm/v1/booking/hours/:memberId', async (req, reply) => {
    const params = MemberParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = Hours.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = `/v1/booking/hours/${encodeURIComponent(params.data.memberId)}`;
    return passThrough(req, reply, await work(records, req, 'PUT', path, body.data));
  });
}

/** The client group of a portal request (the named one, or the contact's only one), or the problem answered. */
function clientOf(req: FastifyRequest, reply: FastifyReply, named?: string): string | undefined {
  const choice = chooseClient(portalCallerOf(req).accesses, named);
  if (choice.ok) return choice.clientId;
  if (choice.code === 'not_found') problem(req, reply, 404, 'not_found', 'Not found');
  else problem(req, reply, 400, 'client_required', 'Choose a client');
  return undefined;
}

/**
 * The contact's side (AF17): the free slots of the client's team, booking one, the contact's own bookings, and moving or
 * cancelling them. work-service decides with the contact's own token (`portal.message`, the access on the client, the
 * slot, the cancel window); the BFF keeps the client to one the contact holds and bounds the bodies. Registered inside the
 * portal routes. The older `/api/portal/v1/meetings` stay "not offered": a booking is a calendar meeting now.
 */
export function registerPortalBookingRoutes(app: FastifyInstance, portal: PortalService): void {
  app.get('/api/portal/v1/booking/slots', async (req, reply) => {
    const query = SlotsQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const client = clientOf(req, reply, query.data.client);
    if (!client) return reply;
    const params = new URLSearchParams({ clientId: client });
    if (query.data.from) params.set('from', query.data.from);
    if (query.data.to) params.set('to', query.data.to);
    return upstreamOr502(req, reply, () =>
      portal.booking(portalCallerOf(req), 'GET', `/v1/portal/booking/slots?${params}`),
    );
  });

  app.get('/api/portal/v1/booking/meetings', async (req, reply) => {
    const query = ListQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const named = query.data.client;
    if (named && !clientOf(req, reply, named)) return reply;
    const path = `/v1/portal/booking/meetings${named ? `?clientId=${named}` : ''}`;
    return upstreamOr502(req, reply, () => portal.booking(portalCallerOf(req), 'GET', path));
  });

  app.post('/api/portal/v1/booking/meetings', async (req, reply) => {
    const body = BookBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const client = clientOf(req, reply, body.data.client);
    if (!client) return reply;
    const { memberId, start, topic } = body.data;
    return upstreamOr502(req, reply, () =>
      portal.booking(portalCallerOf(req), 'POST', '/v1/portal/booking/meetings', {
        clientId: client,
        memberId,
        start,
        ...(topic ? { topic } : {}),
      }),
    );
  });

  app.post('/api/portal/v1/booking/meetings/:id/reschedule', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = MoveBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = `/v1/portal/booking/meetings/${params.data.id}/reschedule`;
    return upstreamOr502(req, reply, () =>
      portal.booking(portalCallerOf(req), 'POST', path, body.data),
    );
  });

  app.post('/api/portal/v1/booking/meetings/:id/cancel', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const path = `/v1/portal/booking/meetings/${params.data.id}/cancel`;
    return upstreamOr502(req, reply, () => portal.booking(portalCallerOf(req), 'POST', path, {}));
  });
}
