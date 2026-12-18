import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  FilesIndexQuery,
  RecordIdParams,
  SaftReadinessBody,
  StatementExportQuery,
} from '../schemas/firm.js';
import {
  filesIndexCall,
  saftReadinessCall,
  statementCall,
  statementExportCall,
} from '../services/firmBridges.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** A bookkeeping CSV goes to the browser as an attachment, never cached; a refusal is the service's answer. */
async function download(
  records: RecordProxy,
  req: FastifyRequest,
  reply: FastifyReply,
  call: ReturnType<typeof statementCall>,
) {
  try {
    const res = await passCall(records, 'document', callerOf(req).token, call);
    if (!res.file) return passThrough(req, reply, res);
    return reply
      .code(200)
      .header('content-type', res.file.contentType)
      .header('content-disposition', res.file.disposition)
      .header('x-content-type-options', 'nosniff')
      .header('cache-control', 'private, no-store')
      .send(res.file.bytes);
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

/**
 * Bank statement view and bookkeeping bridges (AF41, flags `firm.bank_import` and `firm.bookkeeping_bridges`, decided
 * by document-service: 404 while off). Passed through with the member's token; the service decides `client.read`,
 * writes the decision record and its problems come back unchanged. Nothing of a statement or of the facts is logged.
 */
export function registerFirmBridgeRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/files/:id/statement', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'document', callerOf(req).token, statementCall(params.data.id)),
    );
  });

  app.get('/api/firm/v1/files/:id/statement/export', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = StatementExportQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return download(records, req, reply, statementExportCall(params.data.id, query.data.delimiter));
  });

  app.get('/api/firm/v1/bookkeeping/files-index', async (req, reply) => {
    const query = FilesIndexQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return download(records, req, reply, filesIndexCall({ ...query.data }));
  });

  app.post('/api/firm/v1/bookkeeping/saft-readiness', async (req, reply) => {
    const body = SaftReadinessBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      passCall(records, 'document', callerOf(req).token, saftReadinessCall(body.data)),
    );
  });
}
