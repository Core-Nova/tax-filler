import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRecordType, type RecordOperation, type RecordType } from '../models/records.js';
import {
  BulkBody,
  HistoryQuery,
  IdempotencyKey,
  IfMatch,
  ListQuery,
  RecordBody,
  RecordIdParams,
  SendProposalBody,
  TransitionBody,
} from '../schemas/firm.js';
import { listQuery, type RecordHeaders, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

/** The record type of the path, or undefined (a type the contract does not list is 404). */
function typeOf(req: FastifyRequest): RecordType | undefined {
  const records = (req.params as { records?: string }).records ?? '';
  return isRecordType(records) ? records : undefined;
}

function idOf(req: FastifyRequest): string | undefined {
  const params = RecordIdParams.safeParse(req.params);
  return params.success ? params.data.id : undefined;
}

/** `If-Match` and `Idempotency-Key` as sent; undefined when one is present but malformed (400). */
function headersOf(req: FastifyRequest): RecordHeaders | undefined {
  const headers: RecordHeaders = {};
  const ifMatch = req.headers['if-match'];
  const key = req.headers['idempotency-key'];
  if (ifMatch !== undefined) {
    const parsed = IfMatch.safeParse(ifMatch);
    if (!parsed.success) return undefined;
    headers.ifMatch = parsed.data;
  }
  if (key !== undefined) {
    const parsed = IdempotencyKey.safeParse(key);
    if (!parsed.success) return undefined;
    headers.idempotencyKey = parsed.data;
  }
  return headers;
}

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** Where a created record lives on this API (the service's own `Location` names its internal path). */
function locate(reply: FastifyReply, type: RecordType, status: number, body: unknown) {
  const id = (body as { id?: unknown } | undefined)?.id;
  if (status === 201 && typeof id === 'string') {
    reply.header('location', `/api/firm/v1/${type}/${encodeURIComponent(id)}`);
  }
}

/**
 * Forwards one record operation to the owning service through the record proxy and passes its answer on unchanged
 * (labels added). The body is validated by the caller; the headers here.
 */
async function forward(
  req: FastifyRequest,
  reply: FastifyReply,
  records: RecordProxy,
  op: RecordOperation,
  fixed?: RecordType,
) {
  const type = fixed ?? typeOf(req);
  if (!type) return notFound(req, reply);
  const headers = headersOf(req);
  if (!headers) return invalid(req, reply);
  const { token, language } = callerOf(req);
  return upstreamOr502(req, reply, async () => {
    const res = await records.forward(token, type, op, headers, language);
    locate(reply, type, res.status, res.body);
    return res;
  });
}

function registerCollectionRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/:records', async (req, reply) => {
    const query = ListQuery.safeParse(req.query);
    if (!typeOf(req)) return notFound(req, reply);
    if (!query.success) return invalid(req, reply);
    const filters = listQuery(query.data, callerOf(req).claims.memberId);
    return forward(req, reply, records, { kind: 'list', query: filters });
  });

  app.post('/api/firm/v1/:records', async (req, reply) => {
    const body = RecordBody.safeParse(req.body);
    if (!typeOf(req)) return notFound(req, reply);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, records, { kind: 'create', body: body.data });
  });

  app.post('/api/firm/v1/:records/bulk', async (req, reply) => {
    const body = BulkBody.safeParse(req.body);
    if (!typeOf(req)) return notFound(req, reply);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, records, { kind: 'bulk', body: body.data });
  });
}

function registerItemRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/:records/:id', async (req, reply) => {
    const id = idOf(req);
    if (!id) return notFound(req, reply);
    return forward(req, reply, records, { kind: 'read', id });
  });

  app.patch('/api/firm/v1/:records/:id', async (req, reply) => {
    const id = idOf(req);
    if (!id) return notFound(req, reply);
    const body = RecordBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, records, { kind: 'edit', id, body: body.data });
  });

  app.delete('/api/firm/v1/:records/:id', async (req, reply) => {
    const id = idOf(req);
    if (!id) return notFound(req, reply);
    return forward(req, reply, records, { kind: 'delete', id });
  });

  app.post('/api/firm/v1/:records/:id/transitions', async (req, reply) => {
    const id = idOf(req);
    if (!id) return notFound(req, reply);
    const body = TransitionBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, records, { kind: 'transition', id, body: body.data });
  });

  app.get('/api/firm/v1/:records/:id/history', async (req, reply) => {
    const id = idOf(req);
    if (!id) return notFound(req, reply);
    const query = HistoryQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const params = new URLSearchParams();
    if (query.data.cursor) params.set('cursor', query.data.cursor);
    if (query.data.limit) params.set('limit', String(query.data.limit));
    return forward(req, reply, records, { kind: 'history', id, query: params.toString() });
  });
}

/**
 * Sending a proposal for e-signature (`POST /proposals/{id}/send`): a command of practice-service, not a move of the
 * record's machine, so the generic transition route cannot carry it. Same headers and answer as a transition.
 */
function registerSendRoute(app: FastifyInstance, records: RecordProxy) {
  app.post('/api/firm/v1/proposals/:id/send', async (req, reply) => {
    const id = idOf(req);
    if (!id) return notFound(req, reply);
    const body = SendProposalBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, records, { kind: 'send', id, body: body.data }, 'proposals');
  });
}

/**
 * Mailing a portal access's contact the invitation (`POST /portal-access/{id}/invite`): a command of practice-service,
 * so the generic transition route cannot carry it. `If-Match`, no body; the answer is the record with its invitation.
 */
function registerInviteRoute(app: FastifyInstance, records: RecordProxy) {
  app.post('/api/firm/v1/portal-access/:id/invite', async (req, reply) => {
    const id = idOf(req);
    if (!id) return notFound(req, reply);
    return forward(req, reply, records, { kind: 'invite', id }, 'portal-access');
  });
}

/**
 * The record routes of bff-firm.yaml (`firm-records`) for every `RecordType`: passed to the owning service
 * (RECORD_OWNERS) with the member's own token, `If-Match`, `Idempotency-Key` and the merge-patch body; the service
 * decides the record permission and its problems come back unchanged.
 */
export function registerFirmRecordRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerCollectionRoutes(app, records);
  registerItemRoutes(app, records);
  registerSendRoute(app, records);
  registerInviteRoute(app, records);
}
