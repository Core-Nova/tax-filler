import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../clients/records.js';
import {
  DraftMailBody,
  IfMatch,
  JobTemplateParams,
  TemplateBody,
  TemplateEditBody,
  TemplateIdParams,
  TemplateListQuery,
  TemplatePreviewBody,
  TemplateUseBody,
  TemplateUsesQuery,
  TemplateVersionParams,
} from '../schemas/firmTemplates.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { draftMail } from '../services/firmTemplates.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

type Send = (call: RecordCall) => Promise<unknown>;
type Sender = (req: FastifyRequest, reply: FastifyReply) => Send;

/** One call to work-service with the member's token; an answer is passed on, no answer is 502. */
function senderOf(records: RecordProxy): Sender {
  return (req, reply) => (call) =>
    upstreamOr502(req, reply, () => passCall(records, 'work', callerOf(req).token, call));
}

/**
 * The firm templates library (AF38, bff-firm.yaml "templates"): work-service owns the library and decides who may read,
 * write and use it (and the flag `firm.templates`: off, every route here is 404 from the service). The BFF bounds the
 * shapes and passes the member's token; a message is previewed here (render) and made as a draft e-mail through the
 * ordinary mail record route, the text never lives anywhere but in the request and the sealed mail.
 */
export function registerFirmTemplateRoutes(app: FastifyInstance, records: RecordProxy): void {
  const send = senderOf(records);

  app.get('/api/firm/v1/template-library', async (req, reply) => {
    const query = TemplateListQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query.data)) if (value) params.set(key, value);
    const suffix = params.size > 0 ? `?${params}` : '';
    return send(req, reply)({ method: 'GET', path: `/v1/templates${suffix}`, headers: {} });
  });

  app.get('/api/firm/v1/template-library/fields', async (req, reply) =>
    send(req, reply)({ method: 'GET', path: '/v1/templates/fields', headers: {} }),
  );

  app.get('/api/firm/v1/template-library/uses', async (req, reply) => {
    const query = TemplateUsesQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const path = `/v1/templates/uses?target=${query.data.target}`;
    return send(req, reply)({ method: 'GET', path, headers: {} });
  });

  app.post('/api/firm/v1/template-library', async (req, reply) => {
    const body = TemplateBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(
      req,
      reply,
    )({ method: 'POST', path: '/v1/templates', body: body.data, headers: {} });
  });

  app.post('/api/firm/v1/template-library/seed', async (req, reply) =>
    send(req, reply)({ method: 'POST', path: '/v1/templates/seed', headers: {} }),
  );

  app.post('/api/firm/v1/template-library/preview', async (req, reply) => {
    const body = TemplatePreviewBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: '/v1/templates/preview',
      body: body.data,
      headers: {},
    };
    return send(req, reply)(call);
  });

  registerOneTemplate(app, send);
  registerUse(app, send);
  registerDraftMailRoute(app, records);
}

function registerOneTemplate(app: FastifyInstance, send: Sender): void {
  app.get('/api/firm/v1/template-library/:id', async (req, reply) => {
    const params = TemplateIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(
      req,
      reply,
    )({ method: 'GET', path: `/v1/templates/${params.data.id}`, headers: {} });
  });

  app.put('/api/firm/v1/template-library/:id', async (req, reply) => {
    const params = TemplateIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const ifMatch = IfMatch.safeParse(req.headers['if-match']);
    const body = TemplateEditBody.safeParse(req.body);
    if (!ifMatch.success || !body.success) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: `/v1/templates/${params.data.id}`,
      body: body.data,
      headers: { 'if-match': ifMatch.data },
    };
    return send(req, reply)(call);
  });

  app.get('/api/firm/v1/template-library/:id/versions/:version', async (req, reply) => {
    const params = TemplateVersionParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const path = `/v1/templates/${params.data.id}/versions/${params.data.version}`;
    return send(req, reply)({ method: 'GET', path, headers: {} });
  });

  for (const action of ['archive', 'restore'] as const) {
    app.post(`/api/firm/v1/template-library/:id/${action}`, async (req, reply) => {
      const params = TemplateIdParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const path = `/v1/templates/${params.data.id}/${action}`;
      return send(req, reply)({ method: 'POST', path, headers: {} });
    });
  }
}

function registerUse(app: FastifyInstance, send: Sender): void {
  app.post('/api/firm/v1/template-library/:id/render', async (req, reply) => {
    const params = TemplateIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = TemplateUseBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    const path = `/v1/templates/${params.data.id}/render`;
    return send(req, reply)({ method: 'POST', path, body: body.data, headers: {} });
  });

  for (const action of ['render', 'apply'] as const) {
    app.post(`/api/firm/v1/jobs/:jobId/templates/:templateId/${action}`, async (req, reply) => {
      const params = JobTemplateParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const body = TemplateUseBody.safeParse(req.body ?? {});
      if (!body.success) return invalid(req, reply);
      const path = `/v1/jobs/${params.data.jobId}/templates/${params.data.templateId}/${action}`;
      return send(req, reply)({ method: 'POST', path, body: body.data, headers: {} });
    });
  }
}

/** `draft-mail`: renders a message template for a job and makes the draft e-mail of the job's client (not sent). */
export function registerDraftMailRoute(app: FastifyInstance, records: RecordProxy): void {
  app.post('/api/firm/v1/jobs/:jobId/templates/:templateId/draft-mail', async (req, reply) => {
    const params = JobTemplateParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = DraftMailBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const key = req.headers['idempotency-key'];
    const idempotencyKey =
      typeof key === 'string' && /^[0-9a-f-]{36}$/i.test(key) ? key : randomUUID();
    return upstreamOr502(req, reply, () =>
      draftMail(records.upstream, callerOf(req).token, {
        ...params.data,
        ...body.data,
        idempotencyKey,
      }),
    );
  });
}
