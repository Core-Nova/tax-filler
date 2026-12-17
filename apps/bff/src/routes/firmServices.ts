import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../clients/records.js';
import type { FirmService } from '../models/records.js';
import {
  AccessLogQuery,
  DeviceBody,
  InboxQuery,
  PenaltyQuery,
  PreferencesBody,
  RecordIdParams,
} from '../schemas/firm.js';
import { penaltyView } from '../services/penalties.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { passThrough, problem, invalid } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

function send(
  req: FastifyRequest,
  reply: FastifyReply,
  records: RecordProxy,
  service: FirmService,
  call: RecordCall,
) {
  return upstreamOr502(req, reply, () => passCall(records, service, callerOf(req).token, call));
}

function pagedPath(
  base: string,
  query: { limit?: number | undefined; cursor?: string | undefined },
) {
  const params = new URLSearchParams();
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit) params.set('limit', String(query.limit));
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/**
 * The signed-in person's own notification settings, devices and in-app notices (AF19, AF20): passed to
 * notification-service with the member's token. The service answers for the caller only; nothing here names another
 * person.
 */
function registerNotificationRoutes(app: FastifyInstance, records: RecordProxy) {
  const base = '/api/firm/v1/notifications';

  app.get(`${base}/preferences`, async (req, reply) =>
    send(req, reply, records, 'notification', {
      method: 'GET',
      path: '/v1/notifications/preferences',
      headers: {},
    }),
  );

  app.put(`${base}/preferences`, async (req, reply) => {
    const body = PreferencesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, records, 'notification', {
      method: 'PUT',
      path: '/v1/notifications/preferences',
      body: body.data,
      headers: {},
    });
  });

  app.get(`${base}/devices`, async (req, reply) =>
    send(req, reply, records, 'notification', {
      method: 'GET',
      path: '/v1/notifications/devices',
      headers: {},
    }),
  );

  app.post(`${base}/devices`, async (req, reply) => {
    const body = DeviceBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, records, 'notification', {
      method: 'POST',
      path: '/v1/notifications/devices',
      body: body.data,
      headers: {},
    });
  });

  app.delete(`${base}/devices/:id`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, records, 'notification', {
      method: 'DELETE',
      path: `/v1/notifications/devices/${params.data.id}`,
      headers: {},
    });
  });

  app.get(`${base}/inbox`, async (req, reply) => {
    const query = InboxQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const path = query.data.limit
      ? `/v1/notifications/inbox?limit=${query.data.limit}`
      : '/v1/notifications/inbox';
    return send(req, reply, records, 'notification', { method: 'GET', path, headers: {} });
  });

  app.post(`${base}/inbox/:id/read`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, records, 'notification', {
      method: 'POST',
      path: `/v1/notifications/inbox/${params.data.id}/read`,
      headers: {},
    });
  });
}

/**
 * Who reached the firm's records (AF28): audit-service answers only for a partner (`audit.read.firm`; another role is
 * 403, no active firm 404). Entries hold codes and opaque ids, never a name; the client resolves member names itself.
 */
function registerAccessLogRoute(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/access-log', async (req, reply) => {
    const query = AccessLogQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return send(req, reply, records, 'audit', {
      method: 'GET',
      path: pagedPath('/v1/audit/firm', query.data),
      headers: {},
    });
  });
}

/**
 * The fines of a tax year's filing deadlines (AF42): tax-engine's `GET /v1/{country}/{year}/deadlines` with each rule's fine
 * joined to it. An amount the rule pack does not know is `null` (never invented) and `verify` says it is unchecked.
 */
function registerPenaltyRoute(app: FastifyInstance, records: RecordProxy, today: () => string) {
  app.get('/api/firm/v1/penalties', async (req, reply) => {
    const query = PenaltyQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const year = query.data.year ?? Number(today().slice(0, 4));
    try {
      const res = await passCall(records, 'taxengine', callerOf(req).token, {
        method: 'GET',
        path: `/v1/${query.data.country}/${year}/deadlines`,
        headers: {},
      });
      if (res.status !== 200) return passThrough(req, reply, res);
      return reply.code(200).send(penaltyView(res.body));
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
      return problem(req, reply, 502, 'upstream_unavailable', 'Please try again');
    }
  });
}

export function registerFirmServiceRoutes(
  app: FastifyInstance,
  records: RecordProxy,
  today: () => string,
): void {
  registerNotificationRoutes(app, records);
  registerAccessLogRoute(app, records);
  registerPenaltyRoute(app, records, today);
}
