import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { ClientExportCollector, runClientExport } from '../services/clientExport.js';
import { clientRetention, entityErasure, type Outcome } from '../services/entityRetention.js';
import { offboardingView, readClient } from '../services/offboarding.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

const Id = uuid();
const ExportBody = z.object({ purpose: z.enum(['export', 'handover']).default('export') }).strict();
const RetentionBody = z
  .object({
    closedOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .default(null),
    keepYears: z.number().int().min(0).max(100).nullable().default(null),
    legalHold: z.boolean().default(false),
  })
  .strict();
const ErasureBody = z.object({ dryRun: z.boolean().default(true) }).strict();
const IfMatch = z.string().max(20);

function idOf(req: FastifyRequest, key: string): string | undefined {
  const parsed = Id.safeParse((req.params as Record<string, string>)[key]);
  return parsed.success ? parsed.data.toLowerCase() : undefined;
}

async function startExport(req: FastifyRequest, reply: FastifyReply, records: RecordProxy) {
  const clientId = idOf(req, 'id');
  const body = ExportBody.safeParse(req.body ?? {});
  if (!clientId || !body.success) return invalid(req, reply);
  const collector = new ClientExportCollector(records, callerOf(req).token);
  try {
    const outcome = await runClientExport(collector, clientId, body.data.purpose);
    if (outcome.kind === 'answer') return passThrough(req, reply, outcome.res);
    req.log.warn({ clientId, parts: outcome.parts }, 'client export incomplete');
    const code = outcome.tooLarge ? 'export_too_large' : 'export_incomplete';
    return reply
      .code(outcome.tooLarge ? 422 : 502)
      .type('application/problem+json')
      .send({
        type: `https://taxfiller.example/problems/${code}`,
        title: 'Export not made',
        status: outcome.tooLarge ? 422 : 502,
        code,
        parts: outcome.parts,
        requestId: req.id,
      });
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'client export failed');
    return upstreamFailure(req, reply, e);
  }
}

function answer(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<unknown>) {
  if (outcome.kind === 'view') return reply.code(200).send(outcome.body);
  if (outcome.kind === 'pass') return passThrough(req, reply, outcome.res);
  const { status, code, openWork } = outcome;
  return reply
    .code(status)
    .type('application/problem+json')
    .send({
      type: `https://taxfiller.example/problems/${code}`,
      title: 'The entity cannot be deleted now',
      status,
      code,
      ...(openWork ? { openWork } : {}),
      requestId: req.id,
    });
}

async function putRetention(req: FastifyRequest, reply: FastifyReply, records: RecordProxy) {
  const [clientId, entityId] = [idOf(req, 'id'), idOf(req, 'entityId')];
  const body = RetentionBody.safeParse(req.body ?? {});
  const ifMatch = IfMatch.safeParse(req.headers['if-match']);
  if (!clientId || !entityId || !body.success) return invalid(req, reply);
  return upstreamOr502(req, reply, () =>
    passCall(records, 'document', callerOf(req).token, {
      method: 'PUT',
      path: `/v1/entity-retention/${entityId}`,
      body: { clientId, ...body.data },
      headers: ifMatch.success ? { 'if-match': ifMatch.data } : {},
    }),
  );
}

async function runErasure(req: FastifyRequest, reply: FastifyReply, records: RecordProxy) {
  const [clientId, entityId] = [idOf(req, 'id'), idOf(req, 'entityId')];
  const body = ErasureBody.safeParse(req.body ?? {});
  if (!clientId || !entityId || !body.success) return invalid(req, reply);
  try {
    const outcome = await entityErasure(
      records,
      callerOf(req).token,
      { clientId, entityId },
      body.data.dryRun,
    );
    return answer(req, reply, outcome);
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'entity erasure upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

async function retention(req: FastifyRequest, reply: FastifyReply, records: RecordProxy) {
  const clientId = idOf(req, 'id');
  if (!clientId) return invalid(req, reply);
  try {
    return answer(req, reply, await clientRetention(records, callerOf(req).token, clientId));
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'retention upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

function registerRetentionRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/clients/:id/retention', (req, reply) => retention(req, reply, records));
  app.put('/api/firm/v1/clients/:id/entities/:entityId/retention', (req, reply) =>
    putRetention(req, reply, records),
  );
  app.post('/api/firm/v1/clients/:id/entities/:entityId/erasures', (req, reply) =>
    runErasure(req, reply, records),
  );
  app.get('/api/firm/v1/clients/:id/entities/:entityId/erasures', async (req, reply) => {
    const [clientId, entityId] = [idOf(req, 'id'), idOf(req, 'entityId')];
    if (!clientId || !entityId) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'document', callerOf(req).token, {
        method: 'GET',
        path: `/v1/entity-retention/${entityId}/erasures?client=${clientId}`,
        headers: {},
      }),
    );
  });
}

async function checklist(req: FastifyRequest, reply: FastifyReply, records: RecordProxy) {
  const clientId = idOf(req, 'id');
  if (!clientId) return invalid(req, reply);
  const { token } = callerOf(req);
  try {
    const exports = await passCall(records, 'document', token, {
      method: 'GET',
      path: `/v1/client-exports?client=${clientId}`,
      headers: {},
    });
    if (exports.status !== 200) return passThrough(req, reply, exports);
    const client = await readClient(records, token, clientId);
    if (!client.ok) return passThrough(req, reply, { status: client.status, body: client.body });
    return reply.code(200).send(await offboardingView(records, token, client.client, exports.body));
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'offboarding upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

/**
 * Data protection for firms (AF28, flag `firm.data_protection`, decided by document-service: off, 404):
 * - `POST /api/firm/v1/clients/{id}/exports` makes an export of the client group (partners, `client.offboard`), 202;
 * - `GET /api/firm/v1/clients/{id}/exports` lists them; `POST /api/firm/v1/client-exports/{id}/link` gives a 15-minute
 *   download link (each one recorded);
 * - `GET /api/firm/v1/clients/{id}/offboarding` is the offboarding checklist;
 * - `GET /api/firm/v1/clients/{id}/retention`, `PUT .../entities/{entityId}/retention` and
 *   `POST|GET .../entities/{entityId}/erasures`: retention and deletion per entity (the dry run, the run, past runs).
 * The access log's client filter is on the access-log route (`clientId`).
 */
export function registerDataProtectionRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.post('/api/firm/v1/clients/:id/exports', (req, reply) => startExport(req, reply, records));
  app.get('/api/firm/v1/clients/:id/exports', async (req, reply) => {
    const clientId = idOf(req, 'id');
    if (!clientId) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'document', callerOf(req).token, {
        method: 'GET',
        path: `/v1/client-exports?client=${clientId}`,
        headers: {},
      }),
    );
  });
  app.post('/api/firm/v1/client-exports/:id/link', async (req, reply) => {
    const exportId = idOf(req, 'id');
    if (!exportId) return problem(req, reply, 404, 'not_found', 'Not found');
    return upstreamOr502(req, reply, () =>
      passCall(records, 'document', callerOf(req).token, {
        method: 'POST',
        path: `/v1/client-exports/${exportId}/link`,
        headers: {},
      }),
    );
  });
  app.get('/api/firm/v1/clients/:id/offboarding', (req, reply) => checklist(req, reply, records));
  registerRetentionRoutes(app, records);
}
