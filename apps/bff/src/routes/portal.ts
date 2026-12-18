import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { IdempotencyKey, IfMatch } from '../schemas/firm.js';
import {
  ApprovalAnswerBody,
  ClientPageQuery,
  ClientQuery,
  CompleteUploadBody,
  DocumentQuery,
  FeedbackBody,
  HomeQuery,
  InvoiceQuery,
  MessageBody,
  PortalIdParams,
  PortalItemParams,
  UploadBody,
} from '../schemas/portal.js';
import {
  chooseClient,
  type PassedHeaders,
  type PortalOutcome,
  type PortalService,
} from '../services/portal.js';
import { registerPortalBookingRoutes } from './booking.js';
import { registerPortalBrandingRoutes } from './portalBranding.js';
import { upstreamOr502 } from './firmContext.js';
import { portalCallerOf, portalGate } from './portalContext.js';
import { registerPaymentMethodRoutes } from './portalPayments.js';
import { registerProposalRoutes } from './portalProposals.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** `If-Match` and `Idempotency-Key` when sent; undefined when one is malformed (400). */
function passedHeaders(req: FastifyRequest): PassedHeaders | undefined {
  const ifMatch = req.headers['if-match'];
  const key = req.headers['idempotency-key'];
  const headers: PassedHeaders = {};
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

/** `cursor` and `limit` (and `q`) as the service's query string. */
function pageOf(query: {
  cursor?: string | undefined;
  limit?: number | undefined;
  q?: string | undefined;
}) {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.limit) params.set('limit', String(query.limit));
  if (query.cursor) params.set('cursor', query.cursor);
  return params.toString();
}

/** The client group of the request, or its problem (400 `client_required`, 404). */
function clientOr(req: FastifyRequest, reply: FastifyReply, client?: string, entityId?: string) {
  const choice = chooseClient(portalCallerOf(req).accesses, client, entityId);
  if (choice.ok) return choice.clientId;
  if (choice.code === 'not_found') notFound(req, reply);
  else problem(req, reply, 400, 'client_required', 'Choose a client');
  return undefined;
}

function sendOutcome<T>(req: FastifyRequest, reply: FastifyReply, outcome: PortalOutcome<T>) {
  if (!outcome.ok) return passThrough(req, reply, outcome.response);
  return reply.code(200).send(outcome.value);
}

/** Operations no service offers to portal contacts yet (bff-firm.yaml: 501 `not_implemented`). */
const NOT_OFFERED = [
  ['POST', '/api/portal/v1/poas/:id/sign'],
  ['GET', '/api/portal/v1/meetings'],
  ['POST', '/api/portal/v1/meetings'],
  ['POST', '/api/portal/v1/meetings/:id/transitions'],
  ['POST', '/api/portal/v1/changes'],
  ['GET', '/api/portal/v1/colleagues'],
  ['POST', '/api/portal/v1/colleagues'],
] as const;

function registerNotOffered(app: FastifyInstance) {
  for (const [method, url] of NOT_OFFERED) {
    app.route({
      method,
      url,
      handler: async (req, reply) =>
        problem(req, reply, 501, 'not_implemented', 'Not available in the portal yet'),
    });
  }
}

function registerHomeRoutes(app: FastifyInstance, portal: PortalService) {
  // AF27: `client` and `entity` narrow the to-dos to the entity chosen in the portal header
  app.get('/api/portal/v1/home', async (req, reply) => {
    const query = HomeQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return reply.code(200).send(await portal.home(portalCallerOf(req), query.data));
  });

  app.get('/api/portal/v1/entities', async (req, reply) => {
    try {
      return sendOutcome(req, reply, await portal.entities(portalCallerOf(req)));
    } catch (e) {
      return upstreamFailure(req, reply, e);
    }
  });

  app.get('/api/portal/v1/account', async (req, reply) =>
    reply.code(200).send(portal.account(portalCallerOf(req))),
  );
}

function registerTaskRoutes(app: FastifyInstance, portal: PortalService) {
  // AF09: the checklist of each document request, with the kind and period of every line
  app.get('/api/portal/v1/requests', async (req, reply) => {
    const query = ClientQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const clientId = query.data.client;
    if (clientId && !portalCallerOf(req).accesses.some((a) => a.clientId === clientId))
      return notFound(req, reply);
    return upstreamOr502(req, reply, async () => {
      const res = await portal.requests(portalCallerOf(req));
      const body = res.body as { items?: { clientId?: string }[] } | undefined;
      if (res.status !== 200 || !clientId || !Array.isArray(body?.items)) return res;
      return {
        ...res,
        body: { ...body, items: body.items.filter((r) => r.clientId === clientId) },
      };
    });
  });

  app.post('/api/portal/v1/requests/:id/items/:itemId/upload', async (req, reply) => {
    const params = PortalItemParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = ClientQuery.safeParse(req.query);
    const body = UploadBody.safeParse(req.body);
    const headers = passedHeaders(req);
    if (!query.success || !body.success || !headers) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const target = { clientId, requestId: params.data.id, itemId: params.data.itemId };
    try {
      return sendOutcome(
        req,
        reply,
        await portal.upload(portalCallerOf(req), target, body.data, headers),
      );
    } catch (e) {
      return upstreamFailure(req, reply, e);
    }
  });

  app.post('/api/portal/v1/requests/:id/items/:itemId/upload/complete', async (req, reply) => {
    const params = PortalItemParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = ClientQuery.safeParse(req.query);
    const body = CompleteUploadBody.safeParse(req.body);
    if (!query.success || !body.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    const target = { clientId, requestId: params.data.id, itemId: params.data.itemId };
    return upstreamOr502(req, reply, () =>
      portal.completeUpload(portalCallerOf(req), target, body.data.fileId),
    );
  });

  app.post('/api/portal/v1/approvals/:id', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = ApprovalAnswerBody.safeParse(req.body);
    const headers = passedHeaders(req);
    if (!body.success || !headers) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      portal.answer(portalCallerOf(req), params.data.id, body.data, headers),
    );
  });
}

/** AF43 (flag `firm.feedback` in conversation-service: off, 404): the prompt after a filed job or a firm reply, and the rating. */
function registerFeedbackRoutes(app: FastifyInstance, portal: PortalService) {
  app.get('/api/portal/v1/feedback/prompt', async (req, reply) =>
    upstreamOr502(req, reply, () => portal.feedbackPrompt(portalCallerOf(req))),
  );

  app.put('/api/portal/v1/feedback/:id', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = FeedbackBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      portal.rateFeedback(portalCallerOf(req), params.data.id, body.data),
    );
  });
}

function registerInvoiceRoutes(app: FastifyInstance, portal: PortalService) {
  app.get('/api/portal/v1/invoices', async (req, reply) => {
    const query = InvoiceQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const view = { client: query.data.client, entity: query.data.entity };
    return upstreamOr502(req, reply, () =>
      portal.invoices(portalCallerOf(req), pageOf(query.data), view),
    );
  });

  app.get('/api/portal/v1/invoices/:id', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, () => portal.invoice(portalCallerOf(req), params.data.id));
  });

  app.post('/api/portal/v1/invoices/:id/pay', async (req, reply) => {
    const params = PortalIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return upstreamOr502(req, reply, () => portal.pay(portalCallerOf(req), params.data.id));
  });
}

function registerConversationRoutes(app: FastifyInstance, portal: PortalService) {
  app.get('/api/portal/v1/messages', async (req, reply) => {
    const query = ClientPageQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return upstreamOr502(req, reply, () =>
      portal.messages(portalCallerOf(req), clientId, pageOf(query.data)),
    );
  });

  app.get('/api/portal/v1/away', async (req, reply) => {
    const query = ClientQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return upstreamOr502(req, reply, () => portal.away(portalCallerOf(req), clientId));
  });

  app.post('/api/portal/v1/messages', async (req, reply) => {
    const query = ClientQuery.safeParse(req.query);
    const body = MessageBody.safeParse(req.body);
    const headers = passedHeaders(req);
    if (!query.success || !body.success || !headers) return invalid(req, reply);
    const { threadId, entityId, body: text } = body.data;
    const clientId = threadId ? undefined : clientOr(req, reply, query.data.client, entityId);
    if (!threadId && !clientId) return reply;
    return upstreamOr502(req, reply, () =>
      portal.sendMessage(portalCallerOf(req), { threadId, clientId }, text, headers),
    );
  });

  app.get('/api/portal/v1/documents', async (req, reply) => {
    const query = DocumentQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const clientId = clientOr(req, reply, query.data.client);
    if (!clientId) return reply;
    return upstreamOr502(req, reply, () =>
      portal.documents(portalCallerOf(req), clientId, pageOf(query.data), query.data.entity),
    );
  });
}

/**
 * `/api/portal/v1` (AX13 slice B) for a client's portal contacts. Register after the authentication hook (CSRF is
 * checked there for cookie sessions); the portal gate runs first on every portal route.
 */
export function registerPortalRoutes(app: FastifyInstance, portal: PortalService): void {
  app.addHook('preHandler', portalGate(portal));
  registerHomeRoutes(app, portal);
  registerTaskRoutes(app, portal);
  registerInvoiceRoutes(app, portal);
  registerPaymentMethodRoutes(app, portal);
  registerProposalRoutes(app, portal);
  registerConversationRoutes(app, portal);
  registerFeedbackRoutes(app, portal);
  registerPortalBookingRoutes(app, portal);
  registerPortalBrandingRoutes(app, portal);
  registerNotOffered(app);
}
