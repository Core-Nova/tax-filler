import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  IfMatch,
  PlannerQuery,
  TriageQuery,
  RecordBody,
  RecordIdParams,
  ReportParams,
  ReportExportQuery,
  ReportQuery,
  SearchQuery,
} from '../schemas/firm.js';
import { AcceptanceRequestBody } from '../schemas/legalAcceptance.js';
import type { FirmAccountService } from '../services/firmAccount.js';
import {
  isoWeekMonday,
  type FirmScreenService,
  type ScreenOutcome,
} from '../services/firmScreens.js';
import type { RecordProxy } from '../services/records.js';
import { dayOf } from '../services/portal.js';
import { roleMatrix } from '../services/firmRoles.js';
import { callerOf, firmGate, upstreamOr502 } from './firmContext.js';
import { registerFirmAccountingRoutes } from './firmAccounting.js';
import { registerFirmBookRoutes } from './firmBooks.js';
import { registerFirmVatRoutes, type VatImportLimit } from './firmVat.js';
import { registerFirmChatRoutes } from './firmChat.js';
import { registerFirmConsumerRoutes } from './firmConsumer.js';
import { registerFirmEventRoute, type FirmEventDeps } from './firmEvents.js';
import { registerFirmPayrollRoutes } from './firmPayroll.js';
import { registerFirmPartRoutes } from './firmParts.js';
import { registerFirmFeeLetterRoutes } from './firmFeeLetter.js';
import { registerFirmPublicPageRoutes } from './firmPublicPage.js';
import { registerFirmRequestLineRoutes } from './firmRequestLines.js';
import { registerFirmCatalogueRoutes } from './firmCatalogue.js';
import { registerFirmCorporateRoutes } from './firmCorporate.js';
import { registerFirmErasureRoutes } from './firmErasure.js';
import { registerFirmRecordRoutes } from './firmRecords.js';
import { registerFirmRegistrationRoutes } from './firmRegistrations.js';
import { registerFirmServiceRoutes } from './firmServices.js';
import { registerFirmTemplateRoutes } from './firmTemplates.js';
import { registerFirmMailRoutes } from './firmMail.js';
import { registerFirmWorkRoutes } from './firmWork.js';
import { invalid, passThrough, problem } from './problem.js';

export interface FirmDeps {
  records: RecordProxy;
  screens: FirmScreenService;
  account: FirmAccountService;
  /** The event stream `GET /api/firm/v1/events` (slice B); absent: the route does not exist. */
  events?: FirmEventDeps;
  /** TX15: how many ledger packages one member may send in a window; absent: counted in the process. */
  vatImports?: VatImportLimit;
  /** Today's date (`YYYY-MM-DD`) for the planner's default week; tests fix it. */
  today?: () => string;
}

const MERGE_PATCH = 'application/merge-patch+json';

/** JSON Merge Patch bodies (RFC 7396) are JSON; an unreadable one is 400 `malformed_request`. */
function registerMergePatchParser(app: FastifyInstance) {
  if (app.hasContentTypeParser(MERGE_PATCH)) return;
  app.addContentTypeParser(MERGE_PATCH, { parseAs: 'string' }, (_req, body, done) => {
    try {
      done(null, body === '' ? undefined : JSON.parse(body as string));
    } catch {
      done(Object.assign(new Error('malformed merge patch'), { statusCode: 400 }), undefined);
    }
  });
}

/** Sends a composed screen, or the refusal of its main read unchanged. */
function sendScreen<T>(req: FastifyRequest, reply: FastifyReply, outcome: ScreenOutcome<T>) {
  if (!outcome.ok) return passThrough(req, reply, outcome.response);
  return reply.code(200).send(outcome.value);
}

/** Today in the firm's time zone. */
function firmToday(): string {
  return dayOf(new Date());
}

function registerScreenRoutes(app: FastifyInstance, deps: FirmDeps) {
  const { screens } = deps;
  const today = deps.today ?? firmToday;

  app.get('/api/firm/v1/today', async (req, reply) =>
    sendScreen(req, reply, await screens.today(callerOf(req))),
  );

  app.get('/api/firm/v1/triage', async (req, reply) => {
    const query = TriageQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendScreen(req, reply, await screens.triage(callerOf(req), query.data.client));
  });

  app.get('/api/firm/v1/planner', async (req, reply) => {
    const query = PlannerQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const monday = query.data.week ? isoWeekMonday(query.data.week) : today();
    if (!monday) return invalid(req, reply);
    return sendScreen(req, reply, await screens.planner(callerOf(req), monday));
  });

  app.get('/api/firm/v1/reports/:name', async (req, reply) => {
    const params = ReportParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const query = ReportQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendScreen(
      req,
      reply,
      await screens.report(callerOf(req), params.data.name, query.data),
    );
  });

  app.get('/api/firm/v1/reports/:name/export', async (req, reply) => {
    const params = ReportParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const query = ReportExportQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const res = await screens.reportExport(callerOf(req), params.data.name, query.data);
    if (!res.file) return passThrough(req, reply, res);
    return reply
      .code(200)
      .header('content-type', res.file.contentType)
      .header('content-disposition', res.file.disposition)
      .header('cache-control', 'no-store')
      .send(res.file.bytes);
  });

  app.get('/api/firm/v1/search', async (req, reply) => {
    const query = SearchQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendScreen(req, reply, await screens.search(callerOf(req), query.data.q));
  });

  app.get('/api/firm/v1/onboarding', async (req, reply) =>
    sendScreen(req, reply, await screens.onboarding(callerOf(req))),
  );

  app.get('/api/firm/v1/clients/:id/overview', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    return sendScreen(req, reply, await screens.clientOverview(callerOf(req), params.data.id));
  });

  app.get('/api/firm/v1/clients/:id/rail', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    return sendScreen(req, reply, await screens.clientRail(callerOf(req), params.data.id));
  });
}

function registerAccountRoutes(app: FastifyInstance, { account }: FirmDeps) {
  app.get('/api/firm/v1/me', async (req, reply) => {
    const caller = callerOf(req);
    const csrf = req.auth?.via === 'cookie' ? req.auth.session?.csrfToken : undefined;
    return sendScreen(req, reply, await account.me(caller.token, caller.claims, csrf));
  });

  // the roles screen: what each firm role allows, from the catalogue alone (no service call)
  app.get('/api/firm/v1/roles', async (req, reply) => {
    const caller = callerOf(req);
    return reply.code(200).send(roleMatrix(caller.claims.roles, caller.language));
  });

  app.get('/api/firm/v1/firm', async (req, reply) =>
    upstreamOr502(req, reply, () => account.firm(callerOf(req).token)),
  );

  app.get('/api/firm/v1/firm/acceptances', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    return upstreamOr502(req, reply, () => account.acceptances(callerOf(req).token));
  });

  app.post('/api/firm/v1/firm/acceptances', async (req, reply) => {
    const body = AcceptanceRequestBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    reply.header('cache-control', 'no-store');
    return upstreamOr502(req, reply, () => account.accept(callerOf(req).token, body.data));
  });

  app.patch('/api/firm/v1/firm', async (req, reply) => {
    const ifMatch = IfMatch.safeParse(req.headers['if-match']);
    const body = RecordBody.safeParse(req.body);
    if (!ifMatch.success || !body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      account.changeFirm(callerOf(req).token, body.data, ifMatch.data),
    );
  });
}

/**
 * `/api/firm/v1` (AX13): composed screens, the member and the firm, the record routes of every record type (slice A)
 * and the event stream (slice B). Register after the authentication hook (it runs the firm gate after it; CSRF is checked there).
 */
export function registerFirmRoutes(app: FastifyInstance, deps: FirmDeps): void {
  registerMergePatchParser(app);
  app.addHook('preHandler', firmGate);
  registerScreenRoutes(app, deps);
  registerAccountRoutes(app, deps);
  if (deps.events) registerFirmEventRoute(app, deps.events);
  registerFirmWorkRoutes(app, deps.records);
  registerFirmMailRoutes(app, deps.records);
  registerFirmChatRoutes(app, deps.records);
  registerFirmTemplateRoutes(app, deps.records);
  registerFirmPartRoutes(app, deps.records);
  registerFirmServiceRoutes(app, deps.records, deps.today ?? firmToday);
  registerFirmFeeLetterRoutes(app, deps.records);
  registerFirmPublicPageRoutes(app, deps.records);
  registerFirmConsumerRoutes(app, deps.records);
  registerFirmRequestLineRoutes(app, deps.records);
  registerFirmCatalogueRoutes(app, deps.records, deps.today ?? firmToday);
  registerFirmRegistrationRoutes(app, deps.records);
  registerFirmAccountingRoutes(app, deps.records);
  registerFirmVatRoutes(app, deps.records, deps.vatImports);
  registerFirmPayrollRoutes(app, deps.records);
  registerFirmCorporateRoutes(app, deps.records);
  registerFirmErasureRoutes(app, deps.records);
  registerFirmBookRoutes(app, deps.records);
  registerFirmRecordRoutes(app, deps.records);
}
