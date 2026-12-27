import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../models/records.js';
import {
  ConfidentialBody,
  FileVersionBody,
  FileVersionParams,
  FileVisitBody,
  IfMatch,
  RecordIdParams,
  ShowQuery,
} from '../schemas/firm.js';
import { passCall, type RecordProxy } from '../services/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { upstreamFailure } from './problem.js';
import { invalid, passThrough, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** A stored document goes to the browser as an attachment, never cached; anything else is the service's answer. */
function sendBytes(req: FastifyRequest, reply: FastifyReply, res: UpstreamResponse) {
  if (!res.file) return passThrough(req, reply, res);
  return reply
    .code(200)
    .header('content-type', res.file.contentType)
    .header('content-disposition', 'attachment')
    .header('x-content-type-options', 'nosniff')
    .header('cache-control', 'private, no-store')
    .send(res.file.bytes);
}

function run(records: RecordProxy, req: FastifyRequest, reply: FastifyReply, call: RecordCall) {
  return upstreamOr502(req, reply, () => passCall(records, 'document', callerOf(req).token, call));
}

async function download(
  records: RecordProxy,
  req: FastifyRequest,
  reply: FastifyReply,
  path: string,
) {
  try {
    const call: RecordCall = { method: 'GET', path, headers: {} };
    return sendBytes(req, reply, await passCall(records, 'document', callerOf(req).token, call));
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

/** TX21: `?show=special`, the caller's wish to open a paper with special data; document-service decides and records. */
const showSuffix = ({ show }: { show?: 'special' | undefined }) => (show ? `?show=${show}` : '');

/**
 * The document store's routes (AF11): restore from the bin, the versions of a file and their download, the download of
 * the current bytes, and the member's last-visit marker. Operations of document-service that are not a move of the
 * record's machine, so the generic routes cannot carry them. Passed through with the member's token; the service decides
 * the permission, writes the decision record and its problems come back unchanged.
 */
export function registerFirmStoreRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerConfidentialRoutes(app, records);
  app.post('/api/firm/v1/files/visits', async (req, reply) => {
    const body = FileVisitBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return run(records, req, reply, {
      method: 'POST',
      path: '/v1/files/visits',
      body: body.data,
      headers: {},
    });
  });

  app.post('/api/firm/v1/files/:id/restore', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const ifMatch = IfMatch.safeParse(req.headers['if-match']);
    if (!ifMatch.success) return invalid(req, reply);
    return run(records, req, reply, {
      method: 'POST',
      path: `/v1/files/${params.data.id}/restore`,
      headers: { 'if-match': ifMatch.data },
    });
  });

  app.get('/api/firm/v1/files/:id/versions', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return run(records, req, reply, {
      method: 'GET',
      path: `/v1/files/${params.data.id}/versions`,
      headers: {},
    });
  });

  app.post('/api/firm/v1/files/:id/versions', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = FileVersionBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return run(records, req, reply, {
      method: 'POST',
      path: `/v1/files/${params.data.id}/versions`,
      body: body.data,
      headers: {},
    });
  });

  app.post('/api/firm/v1/files/:id/versions/:number/complete', async (req, reply) => {
    const params = FileVersionParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return run(records, req, reply, {
      method: 'POST',
      path: `/v1/files/${params.data.id}/versions/${params.data.number}/complete`,
      headers: {},
    });
  });

  app.get('/api/firm/v1/files/:id/content', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const show = ShowQuery.safeParse(req.query);
    if (!show.success) return invalid(req, reply);
    const path = `/v1/files/${params.data.id}/content`;
    return download(records, req, reply, `${path}${showSuffix(show.data)}`);
  });

  app.get('/api/firm/v1/files/:id/versions/:number/content', async (req, reply) => {
    const params = FileVersionParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const show = ShowQuery.safeParse(req.query);
    if (!show.success) return invalid(req, reply);
    const path = `/v1/files/${params.data.id}/versions/${params.data.number}/content`;
    return download(records, req, reply, `${path}${showSuffix(show.data)}`);
  });
}

/** V23: the firm marks a file confidential (or takes its own mark away); the UI control is a follow-up. */
function registerConfidentialRoutes(app: FastifyInstance, records: RecordProxy): void {
  /** A confidential file never reaches a portal contact and is left out of the client export. */
  app.post('/api/firm/v1/files/:id/confidential', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = ConfidentialBody.safeParse(req.body ?? {});
    const ifMatch = IfMatch.optional().safeParse(req.headers['if-match']);
    if (!body.success || !ifMatch.success) return invalid(req, reply);
    return run(records, req, reply, {
      method: 'POST',
      path: `/v1/files/${params.data.id}/confidential`,
      body: body.data,
      headers: ifMatch.data === undefined ? {} : { 'if-match': ifMatch.data },
    });
  });

  app.delete('/api/firm/v1/files/:id/confidential', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const ifMatch = IfMatch.safeParse(req.headers['if-match']);
    if (!ifMatch.success) return invalid(req, reply);
    return run(records, req, reply, {
      method: 'DELETE',
      path: `/v1/files/${params.data.id}/confidential`,
      headers: { 'if-match': ifMatch.data },
    });
  });
}
