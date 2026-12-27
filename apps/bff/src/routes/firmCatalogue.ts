import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AddServicesBody,
  CatalogueDetailQuery,
  CatalogueKeyParams,
  CatalogueQuery,
  DeadlineDecisionBody,
  GenerateDeadlinesQuery,
  IdempotencyKey,
  JobDocumentRequestBody,
  RecordIdParams,
  StartWorkBody,
} from '../schemas/firmCatalogue.js';
import { namedGeneration, namedService } from '../services/calendarTitles.js';
import { addCatalogueServices, readCalendarTitles } from '../services/firmCatalogue.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** The catalogue of ready-made services, one of them with the names of its dates, and the addition to the firm. */
function registerCatalogueRoutes(
  app: FastifyInstance,
  records: RecordProxy,
  today: () => string,
): void {
  app.get('/api/firm/v1/service-catalogue', async (req, reply) => {
    const query = CatalogueQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query.data)) if (value) params.set(key, value);
    const filters = params.size > 0 ? `?${params.toString()}` : '';
    const path = `/v1/service-catalogue${filters}`;
    return upstreamOr502(req, reply, () =>
      passCall(records, 'practice', callerOf(req).token, { method: 'GET', path, headers: {} }),
    );
  });

  app.get('/api/firm/v1/service-catalogue/:key', async (req, reply) => {
    const params = CatalogueKeyParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = CatalogueDetailQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const { token } = callerOf(req);
    const path = `/v1/service-catalogue/${params.data.key}`;
    const year = Number(today().slice(0, 4));
    return upstreamOr502(req, reply, async () => {
      const [detail, titles] = await Promise.all([
        passCall(records, 'practice', token, { method: 'GET', path, headers: {} }),
        readCalendarTitles(records.upstream, token, query.data.country, year),
      ]);
      return detail.status === 200
        ? { ...detail, body: namedService(detail.body, titles) }
        : detail;
    });
  });

  app.post('/api/firm/v1/service-catalogue/add', async (req, reply) => {
    const body = AddServicesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      addCatalogueServices(records.upstream, callerOf(req).token, body.data),
    );
  });

  app.get('/api/firm/v1/clients/:id/service-suggestions', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const path = `/v1/clients/${params.data.id}/service-suggestions`;
    return upstreamOr502(req, reply, () =>
      passCall(records, 'practice', callerOf(req).token, { method: 'GET', path, headers: {} }),
    );
  });
}

/** One-off work started from a job template, and a job's document list sent to the client in one step. */
function registerStartRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.post('/api/firm/v1/job-templates/:id/start', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const key = IdempotencyKey.safeParse(req.headers['idempotency-key']);
    const body = StartWorkBody.safeParse(req.body);
    if (!key.success || !body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'work', callerOf(req).token, {
        method: 'POST',
        path: `/v1/job-templates/${params.data.id}/start`,
        body: body.data,
        headers: { 'idempotency-key': key.data },
      }),
    );
  });

  app.post('/api/firm/v1/jobs/:id/document-request', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = JobDocumentRequestBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'work', callerOf(req).token, {
        method: 'POST',
        path: `/v1/jobs/${params.data.id}/document-request`,
        body: body.data,
        headers: {},
      }),
    );
  });
}

/** The deadlines of a year: the sure ones made by work-service, the others named so that a person can decide. */
function registerDeadlineRoute(app: FastifyInstance, records: RecordProxy): void {
  app.post('/api/firm/v1/deadlines/generate', async (req, reply) => {
    const query = GenerateDeadlinesQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const { token } = callerOf(req);
    const { country, year } = query.data;
    return upstreamOr502(req, reply, async () => {
      const path = `/v1/deadlines/generate?year=${String(year)}`;
      const made = await passCall(records, 'work', token, { method: 'POST', path, headers: {} });
      if (made.status !== 200) return made;
      const titles = await readCalendarTitles(records.upstream, token, country, year);
      return { ...made, body: namedGeneration(made.body, titles) };
    });
  });

  app.put('/api/firm/v1/deadlines/decisions', async (req, reply) => {
    const body = DeadlineDecisionBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = '/v1/deadlines/decisions';
    return upstreamOr502(req, reply, () =>
      passCall(records, 'work', callerOf(req).token, {
        method: 'PUT',
        path,
        body: body.data,
        headers: {},
      }),
    );
  });
}

/**
 * Ready-made services and the work that comes from them (TX15, TX16; flags `firm.service_catalogue` and
 * `firm.deadline_generation`, read by practice-service and work-service: off, their 404 comes back). Every call carries
 * the member's own token and the service decides.
 */
export function registerFirmCatalogueRoutes(
  app: FastifyInstance,
  records: RecordProxy,
  today: () => string,
): void {
  registerCatalogueRoutes(app, records, today);
  registerStartRoutes(app, records);
  registerDeadlineRoute(app, records);
}
