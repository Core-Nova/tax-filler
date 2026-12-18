import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../clients/records.js';
import type { FirmService } from '../models/records.js';
import { AccessLogQuery, PenaltyQuery } from '../schemas/firm.js';
import { penaltyView } from '../services/penalties.js';
import { automationsFor, workflowKinds } from '../services/workflows.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { registerBookingRoutes } from './booking.js';
import { registerCalendarRoutes } from './calendar.js';
import { registerCapacitySettingsRoutes } from './capacitySettings.js';
import { registerFirmBrandingRoutes } from './firmBranding.js';
import { registerPlannerRoutes } from './planner.js';
import { registerTimeTrackingRoutes } from './timeTracking.js';
import { registerDataProtectionRoutes } from './dataProtection.js';
import { registerHandBackRoute } from './handBack.js';
import { registerNotificationRoutes } from './notificationRoutes.js';
import { registerRecurringWorkRoutes } from './recurringWork.js';
import { passThrough, invalid, upstreamFailure } from './problem.js';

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
  query: { limit?: number | undefined; cursor?: string | undefined; clientId?: string | undefined },
) {
  const params = new URLSearchParams();
  if (query.clientId) params.set('clientId', query.clientId);
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit) params.set('limit', String(query.limit));
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/**
 * Who reached the firm's records (AF28): audit-service answers only for a partner (`audit.read.firm`; another role is
 * 403, no active firm 404). Entries hold codes and opaque ids, never a name; the client resolves member names itself.
 * `clientId` keeps the records about one client group ("who opened which client", AF28).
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
      return upstreamFailure(req, reply, e);
    }
  });
}

/**
 * The Workflows page (AF52), for every member: the record kinds with their statuses, and the automation rules from
 * work-service with the member's token. A 404 (no active firm) passes through; a 403 or no answer leaves the kinds
 * and says why the rules are missing, so the page still explains the lifecycles.
 */
function registerWorkflowsRoute(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/workflows', async (req, reply) => {
    const caller = callerOf(req);
    let status: number | null = null;
    let body: unknown = null;
    try {
      const res = await passCall(records, 'work', caller.token, {
        method: 'GET',
        path: '/v1/automations?limit=100',
        headers: {},
      });
      if (res.status === 404) return passThrough(req, reply, res);
      status = res.status;
      body = res.body;
    } catch (e) {
      req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
    }
    return reply.code(200).send({
      kinds: workflowKinds(caller.language),
      automations: automationsFor(status, body),
    });
  });
}

export function registerFirmServiceRoutes(
  app: FastifyInstance,
  records: RecordProxy,
  today: () => string,
): void {
  registerNotificationRoutes(app, records, '/api/firm/v1/notifications');
  registerAccessLogRoute(app, records);
  registerDataProtectionRoutes(app, records);
  registerPenaltyRoute(app, records, today);
  registerWorkflowsRoute(app, records);
  registerHandBackRoute(app, records);
  registerCapacitySettingsRoutes(app, records);
  registerFirmBrandingRoutes(app, records);
  registerPlannerRoutes(app, records);
  registerTimeTrackingRoutes(app, records);
  registerCalendarRoutes(app, records);
  registerBookingRoutes(app, records);
  registerRecurringWorkRoutes(app, records);
}
