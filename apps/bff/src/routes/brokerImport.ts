import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ifMatchOf, isOk, relay, up } from '../appShared.js';
import type { BrokerImportClient } from '../clients/brokerImport.js';
import type { FilingClient, UpstreamResponse } from '../upstream.js';
import { CaseParams } from './caseRoutes.js';
import { invalid, problem } from './problem.js';

const CSV = 'text/csv';
/** document-service's limit for a trade list; a larger body is refused here before any call. */
export const BROKER_CSV_BODY_LIMIT = 2 * 1024 * 1024;
const ConfirmManyBody = z.object({
  documentIds: z.array(z.string().uuid()).min(1).max(500),
});
const Issue = z.object({
  row: z.number().int().min(0).max(1_000_000),
  column: z.string().max(40),
  code: z.string().regex(/^[a-z_]{1,40}$/),
});

const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'unauthenticated', 'Sign in required');

/** A text/csv body arrives as bytes: the BFF never reads it (document-service parses and refuses). */
function registerCsvParser(app: FastifyInstance) {
  if (app.hasContentTypeParser(CSV)) return;
  app.addContentTypeParser(
    CSV,
    { parseAs: 'buffer', bodyLimit: BROKER_CSV_BODY_LIMIT },
    (_r, body, done) => {
      done(null, body);
    },
  );
}

/** The problems of a refused file, kept to row, column and code (a service can never smuggle a cell through). */
function issuesOf(body: unknown): z.infer<typeof Issue>[] {
  const raw = (body as { issues?: unknown } | undefined)?.issues;
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .map((i) => Issue.safeParse(i))
    .flatMap((r) => (r.success ? [r.data] : []));
}

/** document-service's answer: 422 `broker_csv_invalid` keeps its issues, everything else as any relay. */
function relayImport(req: FastifyRequest, reply: FastifyReply, res: UpstreamResponse) {
  const code = (res.body as { code?: unknown } | undefined)?.code;
  if (res.status !== 422 || code !== 'broker_csv_invalid') return relay(req, reply, res);
  return reply
    .code(422)
    .type('application/problem+json')
    .send({
      type: 'https://taxfiller.example/problems/broker_csv_invalid',
      title: 'The file is not a valid trade list',
      status: 422,
      code,
      requestId: req.id,
      issues: issuesOf(res.body),
    });
}

async function importCsv(
  filing: FilingClient,
  client: BrokerImportClient,
  req: FastifyRequest,
  reply: FastifyReply,
) {
  if (!req.auth) return unauthenticated(req, reply);
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  const type = (req.headers['content-type'] ?? '').toLowerCase();
  if (!type.startsWith(CSV)) {
    return problem(req, reply, 415, 'unsupported_content_type', 'The file type is not supported');
  }
  const found = await up(filing.getCase(req.auth.token, params.data.id));
  if (!isOk(found)) return relay(req, reply, found);
  const taxYear = (found.body as { taxYear?: unknown } | undefined)?.taxYear;
  if (typeof taxYear !== 'number')
    return problem(req, reply, 502, 'upstream_error', 'Please try again');
  const csv = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const res = await up(client.importCsv(req.auth.token, params.data.id, taxYear, csv));
  reply.header('cache-control', 'no-store');
  return relayImport(req, reply, res);
}

async function template(client: BrokerImportClient, req: FastifyRequest, reply: FastifyReply) {
  const res = await up(client.template());
  if (!res.file)
    return relay(req, reply, res.status === 200 ? { status: 502, body: undefined } : res);
  return reply
    .code(200)
    .type(res.file.contentType)
    .header('content-disposition', res.file.disposition)
    .header('cache-control', 'public, max-age=3600')
    .header('x-content-type-options', 'nosniff')
    .send(res.file.bytes);
}

async function confirmMany(client: BrokerImportClient, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return unauthenticated(req, reply);
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  const body = ConfirmManyBody.safeParse(req.body);
  if (!body.success) return invalid(req, reply);
  const res = await up(
    client.confirmMany(req.auth.token, params.data.id, body.data.documentIds, ifMatchOf(req)),
  );
  return relay(req, reply, res);
}

/**
 * The broker CSV import (K19, flag `documents.broker_csv`, decided by document-service and filing-service: 404 while
 * off). Case routes, so an accountant's acting session sends the delegated token. The template is public: column names only.
 */
export function registerBrokerImportRoutes(
  app: FastifyInstance,
  filing: FilingClient,
  client: BrokerImportClient,
): void {
  registerCsvParser(app);
  app.post(
    '/api/v1/cases/:id/documents/broker-csv',
    { bodyLimit: BROKER_CSV_BODY_LIMIT, config: { uploadRefusals: true } },
    async (req, reply) => importCsv(filing, client, req, reply),
  );
  app.get('/api/v1/documents/broker-csv/template', async (req, reply) =>
    template(client, req, reply),
  );
  app.post('/api/v1/cases/:id/proposals/confirm-many', async (req, reply) =>
    confirmMany(client, req, reply),
  );
}
