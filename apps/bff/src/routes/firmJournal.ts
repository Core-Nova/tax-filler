import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  AccountMappingBody,
  IfMatch,
  JournalImportParams,
  JournalLinesQuery,
  JournalListQuery,
  JournalScopeQuery,
} from '../schemas/firm.js';
import {
  JOURNAL_BODY_LIMIT,
  importConfirmCall,
  importDeleteCall,
  importGetCall,
  importLinesCall,
  importsListCall,
  mappingGetCall,
  mappingPutCall,
  previewCall,
} from '../services/firmJournal.js';
import { passCall, type RecordCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const CSV = 'text/csv';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

const send = (req: FastifyRequest, reply: FastifyReply, records: RecordProxy, call: RecordCall) =>
  upstreamOr502(req, reply, () => passCall(records, 'document', callerOf(req).token, call));

/** A `text/csv` body arrives as bytes: the BFF never reads it (document-service parses and refuses). */
function registerCsvParser(app: FastifyInstance) {
  if (app.hasContentTypeParser(CSV)) return;
  app.addContentTypeParser(
    CSV,
    { parseAs: 'buffer', bodyLimit: JOURNAL_BODY_LIMIT },
    (_r, body, done) => {
      done(null, body);
    },
  );
}

/** The `If-Match` of a mapping save: absent is fine (a first mapping), an unreadable one is `null` (400). */
function mappingIfMatch(req: FastifyRequest): string | undefined | null {
  const header = req.headers['if-match'];
  if (header === undefined) return undefined;
  const parsed = IfMatch.safeParse(header);
  return parsed.success ? parsed.data : null;
}

function registerMappingRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/bookkeeping/account-mapping', async (req, reply) => {
    const query = JournalScopeQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return send(req, reply, records, mappingGetCall(query.data));
  });

  app.put('/api/firm/v1/bookkeeping/account-mapping', async (req, reply) => {
    const query = JournalScopeQuery.safeParse(req.query);
    const body = AccountMappingBody.safeParse(req.body);
    const ifMatch = mappingIfMatch(req);
    if (!query.success || !body.success || ifMatch === null) return invalid(req, reply);
    return send(req, reply, records, mappingPutCall(query.data, body.data, ifMatch));
  });
}

function registerPreviewRoute(app: FastifyInstance, records: RecordProxy) {
  app.post(
    '/api/firm/v1/bookkeeping/journal-imports',
    { bodyLimit: JOURNAL_BODY_LIMIT, config: { uploadRefusals: true } },
    async (req, reply) => {
      const query = JournalScopeQuery.safeParse(req.query);
      if (!query.success) return invalid(req, reply);
      const type = (req.headers['content-type'] ?? '').toLowerCase();
      if (!type.startsWith(CSV)) {
        return problem(
          req,
          reply,
          415,
          'unsupported_content_type',
          'The file type is not supported',
        );
      }
      const csv = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      return send(req, reply, records, previewCall(query.data, csv));
    },
  );
}

function registerImportRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/bookkeeping/journal-imports', async (req, reply) => {
    const query = JournalListQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return send(req, reply, records, importsListCall(query.data));
  });

  app.get('/api/firm/v1/bookkeeping/journal-imports/:importId', async (req, reply) => {
    const params = JournalImportParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, records, importGetCall(params.data.importId));
  });

  app.delete('/api/firm/v1/bookkeeping/journal-imports/:importId', async (req, reply) => {
    const params = JournalImportParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, records, importDeleteCall(params.data.importId));
  });

  app.get('/api/firm/v1/bookkeeping/journal-imports/:importId/lines', async (req, reply) => {
    const params = JournalImportParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = JournalLinesQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return send(req, reply, records, importLinesCall(params.data.importId, query.data));
  });

  app.post('/api/firm/v1/bookkeeping/journal-imports/:importId/confirm', async (req, reply) => {
    const params = JournalImportParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, records, importConfirmCall(params.data.importId));
  });
}

/**
 * The journal import of a client (AF41, flag `firm.journal_import`, decided by document-service: 404 while off): the
 * account mapping and the two-step import (preview, then confirm). Passed through with the member's token; the service
 * decides the permission and writes the decision record, its problems (409 codes, 413, 415, 422 `journal_invalid`
 * with `issues`, 428) come back unchanged. The CSV goes through as bytes, never parsed, never logged.
 */
export function registerFirmJournalRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerCsvParser(app);
  registerMappingRoutes(app, records);
  registerPreviewRoute(app, records);
  registerImportRoutes(app, records);
}
