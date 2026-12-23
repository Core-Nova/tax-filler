import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { FirmService, RecordCall } from '../models/records.js';
import { AccessLogQuery, PenaltyQuery } from '../schemas/firm.js';
import { penaltyView } from '../services/penalties.js';
import { LIFECYCLE_SERVICES } from '../models/recordKinds.js';
import { RecordKindsCache } from '../services/recordKindsCache.js';
import { automationsFor, servedKinds, workflowKinds } from '../services/workflows.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { registerBookingRoutes } from './booking.js';
import { registerCalendarRoutes } from './calendar.js';
import { registerCapacitySettingsRoutes } from './capacitySettings.js';
import { registerFirmBrandingRoutes } from './firmBranding.js';
import { registerPlannerRoutes } from './planner.js';
import { registerTimeTrackingRoutes } from './timeTracking.js';
import { registerDataProtectionRoutes } from './dataProtection.js';
import { registerFirmExportRoutes } from './firmExports.js';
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

/** The keys of the access-log query passed to audit-service, in this order (nothing else is). */
const ACCESS_LOG_KEYS = [
  'clientId',
  'actorId',
  'permission',
  'result',
  'from',
  'to',
  'cursor',
  'limit',
] as const;

function pagedPath(
  base: string,
  query: Partial<Record<(typeof ACCESS_LOG_KEYS)[number], string | number | undefined>>,
) {
  const params = new URLSearchParams();
  for (const key of ACCESS_LOG_KEYS) {
    const value = query[key];
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/**
 * Who reached the firm's records (AF28): audit-service answers only for a partner (`audit.read.firm`; another role is
 * 403, no active firm 404). Entries hold codes and opaque ids, never a name; the client resolves member names itself.
 * `clientId` keeps the records about one client group ("who opened which client", AF28); AF04 `actorId`, `permission`,
 * `result`, `from` and `to` narrow the whole log, not only the loaded page.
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

/** Work-service's automation rules with the member's token: the answer, or `null` when it did not answer. */
async function askRules(req: FastifyRequest, records: RecordProxy, token: string) {
  try {
    return await passCall(records, 'work', token, {
      method: 'GET',
      path: '/v1/automations?limit=100',
      headers: {},
    });
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
    return null;
  }
}

/**
 * The Workflows page (AF52), for every member: the record kinds with the lifecycles their services serve (asked in
 * parallel, kept a minute), and the automation rules from work-service with the member's token. A 404 (no active
 * firm) passes through; a 403 or no answer leaves the kinds and says why the rules are missing; a service that does
 * not answer leaves only its own kinds unavailable, so the page still explains the others.
 */
function registerWorkflowsRoute(app: FastifyInstance, records: RecordProxy) {
  const kinds = new RecordKindsCache(async (service, token) => {
    const res = await passCall(records, service, token, {
      method: 'GET',
      path: '/v1/record-kinds',
      headers: {},
    });
    return servedKinds(res.status, res.body);
  });
  app.get('/api/firm/v1/workflows', async (req, reply) => {
    const caller = callerOf(req);
    const rules = askRules(req, records, caller.token);
    const lifecycles = kinds.all(LIFECYCLE_SERVICES, caller.token);
    const [res, answers] = await Promise.all([rules, lifecycles]);
    if (res?.status === 404) return passThrough(req, reply, res);
    return reply.code(200).send({
      kinds: workflowKinds(caller.language, answers),
      automations: automationsFor(res?.status ?? null, res?.body ?? null),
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
  registerFirmExportRoutes(app, records);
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
