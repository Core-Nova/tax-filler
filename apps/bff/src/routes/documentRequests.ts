import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import {
  CreateDocumentRequestBody,
  DismissItemBody,
  RequestItemParams,
  RequestParams,
} from '../schemas/documentRequests.js';
import { CaseParams } from '../schemas/finish.js';
import type { DocumentRequestService } from '../services/documentRequests.js';
import { invalid, problem, problemWith } from './problem.js';

function send(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<unknown>) {
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(outcome.status).header('cache-control', 'no-store').send(outcome.value);
}

const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'unauthenticated', 'Sign in required');

/**
 * Document requests (N12). Case routes, so an accountant's acting session sends the delegated token (PV10) and the
 * client's own session their own: filing-service decides which of the two may ask, dismiss or cancel.
 */
export function registerDocumentRequestRoutes(
  app: FastifyInstance,
  requests: DocumentRequestService,
): void {
  app.get('/api/v1/cases/:id/document-requests', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    return send(req, reply, await requests.list(req.auth.token, params.data.id));
  });

  app.post('/api/v1/cases/:id/document-requests', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = CaseParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
    const body = CreateDocumentRequestBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await requests.create(req.auth.token, params.data.id, body.data));
  });

  app.post(
    '/api/v1/cases/:id/document-requests/:requestId/items/:itemId/dismiss',
    async (req, reply) => {
      if (!req.auth) return unauthenticated(req, reply);
      const params = RequestItemParams.safeParse(req.params);
      if (!params.success) return problem(req, reply, 404, 'request_not_found', 'Not found');
      const body = DismissItemBody.safeParse(req.body ?? {});
      if (!body.success) return invalid(req, reply);
      const { id, requestId, itemId } = params.data;
      const item = { caseId: id, requestId, itemId };
      return send(req, reply, await requests.dismiss(req.auth.token, item, body.data));
    },
  );

  app.post('/api/v1/cases/:id/document-requests/:requestId/cancel', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = RequestParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'request_not_found', 'Not found');
    const { id, requestId } = params.data;
    return send(req, reply, await requests.cancel(req.auth.token, id, requestId));
  });
}
