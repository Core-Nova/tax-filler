import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { uuid } from '../schemas/formats.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { problem } from './problem.js';

const Id = uuid();

/** Forwards one call to document-service with the member's own token and relays its answer (403, 404, 409 as sent). */
function forwardToDocument(
  req: FastifyRequest,
  reply: FastifyReply,
  records: RecordProxy,
  method: 'GET' | 'POST',
  path: string,
) {
  return upstreamOr502(req, reply, () =>
    passCall(records, 'document', callerOf(req).token, { method, path, headers: {} }),
  );
}

function exportPath(req: FastifyRequest, suffix: string): string | undefined {
  const parsed = Id.safeParse((req.params as Record<string, string>).id);
  return parsed.success ? `/v1/firm-exports/${parsed.data.toLowerCase()}${suffix}` : undefined;
}

/**
 * The firm-wide export of every client's files (AF27, flags `firm.files` and `firm.firm_export`, decided by
 * document-service: off, 404; `client.offboard`, partners only: another role 403):
 * - `POST /api/firm/v1/firm-exports` starts one, 202 (409 `export_running` with the running one's `exportId`);
 * - `GET /api/firm/v1/firm-exports` lists the last 20; `GET .../{id}` is one with its progress;
 * - `POST .../{id}/link` gives a 15-minute download link of a ready one (each one recorded).
 * The BFF keeps nothing and builds nothing: document-service's worker does; the member's token is forwarded as it is.
 */
export function registerFirmExportRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.post('/api/firm/v1/firm-exports', (req, reply) =>
    forwardToDocument(req, reply, records, 'POST', '/v1/firm-exports'),
  );
  app.get('/api/firm/v1/firm-exports', (req, reply) =>
    forwardToDocument(req, reply, records, 'GET', '/v1/firm-exports'),
  );
  app.get('/api/firm/v1/firm-exports/:id', (req, reply) => {
    const path = exportPath(req, '');
    if (!path) return problem(req, reply, 404, 'not_found', 'Not found');
    return forwardToDocument(req, reply, records, 'GET', path);
  });
  app.post('/api/firm/v1/firm-exports/:id/link', (req, reply) => {
    const path = exportPath(req, '/link');
    if (!path) return problem(req, reply, 404, 'not_found', 'Not found');
    return forwardToDocument(req, reply, records, 'POST', path);
  });
}
