import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../clients/records.js';
import {
  ChecklistBody,
  CommentBody,
  CommentsQuery,
  IdempotencyKey,
  IfMatch,
  InboxSettingsBody,
  RecordIdParams,
} from '../schemas/firm.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/**
 * The two job-review reads and writes that are not record routes (bff-firm.yaml): the checklist of a job (work-service)
 * and the comment thread of a record (conversation-service). Passed through with the member's token; the owning
 * service decides the permission and its problems come back unchanged.
 */
export function registerFirmWorkRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/jobs/:id/checklist', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call: RecordCall = {
      method: 'GET',
      path: `/v1/checklists/${params.data.id}`,
      headers: {},
    };
    return upstreamOr502(req, reply, () => passCall(records, 'work', callerOf(req).token, call));
  });

  app.put('/api/firm/v1/jobs/:id/checklist', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const ifMatch = IfMatch.safeParse(req.headers['if-match']);
    const body = ChecklistBody.safeParse(req.body);
    if (!ifMatch.success || !body.success) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: `/v1/checklists/${params.data.id}`,
      body: body.data,
      headers: { 'if-match': ifMatch.data },
    };
    return upstreamOr502(req, reply, () => passCall(records, 'work', callerOf(req).token, call));
  });

  app.get('/api/firm/v1/inbox/settings', async (req, reply) => {
    const call: RecordCall = { method: 'GET', path: '/v1/inbox/settings', headers: {} };
    return upstreamOr502(req, reply, () =>
      passCall(records, 'conversation', callerOf(req).token, call),
    );
  });

  app.put('/api/firm/v1/inbox/settings', async (req, reply) => {
    const body = InboxSettingsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: '/v1/inbox/settings',
      body: body.data,
      headers: {},
    };
    return upstreamOr502(req, reply, () =>
      passCall(records, 'conversation', callerOf(req).token, call),
    );
  });

  app.get('/api/firm/v1/comments', async (req, reply) => {
    const query = CommentsQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const params = new URLSearchParams({ record: query.data.record });
    if (query.data.cursor) params.set('cursor', query.data.cursor);
    if (query.data.limit) params.set('limit', String(query.data.limit));
    const call: RecordCall = { method: 'GET', path: `/v1/comments?${params}`, headers: {} };
    return upstreamOr502(req, reply, () =>
      passCall(records, 'conversation', callerOf(req).token, call),
    );
  });

  app.post('/api/firm/v1/comments', async (req, reply) => {
    const body = CommentBody.safeParse(req.body);
    const key = req.headers['idempotency-key'];
    const idempotency = key === undefined ? undefined : IdempotencyKey.safeParse(key);
    if (!body.success || (idempotency && !idempotency.success)) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: '/v1/comments',
      body: body.data,
      headers: idempotency?.success ? { 'idempotency-key': idempotency.data } : {},
    };
    return upstreamOr502(req, reply, () =>
      passCall(records, 'conversation', callerOf(req).token, call),
    );
  });
}
