import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { FirmService, RecordCall } from '../models/records.js';
import {
  AmlAnswersBody,
  AmlCheckBody,
  AmlCheckParams,
  AmlDocumentBody,
  AmlDocumentParams,
  AmlHoldBody,
  AmlOwnerBody,
  AmlRetentionBody,
  BillingSettingsBody,
  IdempotencyKey,
  IfMatch,
  PaymentBody,
  CreditNoteBody,
  DebitNoteBody,
  RecordIdParams,
  SortBody,
  SortQueueQuery,
  TimesheetActionParams,
  TimesheetParams,
} from '../schemas/firm.js';
import { attachAmlEvidence } from '../services/amlEvidence.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { registerFirmBridgeRoutes } from './firmBridges.js';
import { registerFirmJournalRoutes } from './firmJournal.js';
import { registerFirmStatementMatchingRoutes } from './firmStatementMatching.js';
import { registerFirmStoreRoutes } from './firmStore.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

type Headers = Record<string, string>;

/** `If-Match` of the request, `null` when it is missing or unreadable (400). */
function ifMatchOf(req: FastifyRequest): string | null {
  const parsed = IfMatch.safeParse(req.headers['if-match']);
  return parsed.success ? parsed.data : null;
}

/** `Idempotency-Key` of the request: absent is fine (`{}`), a malformed one is `null` (400). */
function keyHeaders(req: FastifyRequest): Headers | null {
  const key = req.headers['idempotency-key'];
  if (key === undefined) return {};
  const parsed = IdempotencyKey.safeParse(key);
  return parsed.success ? { 'idempotency-key': parsed.data } : null;
}

function send(
  req: FastifyRequest,
  reply: FastifyReply,
  records: RecordProxy,
  service: FirmService,
  call: RecordCall,
) {
  return upstreamOr502(req, reply, () => passCall(records, service, callerOf(req).token, call));
}

/**
 * The part routes of files, timesheets, AML files and invoices (AF11, AF23, AF24, AF31) and the firm's billing
 * settings (AF40): operations of the owning service that are not a move of the record's machine, so the generic routes
 * cannot carry them. Passed through with the member's token; the service decides the permission and its problems come
 * back unchanged.
 */
export function registerFirmPartRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerFileAndTimeRoutes(app, records);
  registerFirmStoreRoutes(app, records);
  registerFirmBridgeRoutes(app, records);
  registerFirmJournalRoutes(app, records);
  registerFirmStatementMatchingRoutes(app, records);
  registerAmlRoutes(app, records);
  registerAmlRetentionRoutes(app, records);
  registerInvoiceRoutes(app, records);
  registerRequestRoutes(app, records);
}

function registerFileAndTimeRoutes(app: FastifyInstance, records: RecordProxy) {
  /** Checks the uploaded bytes of a firm file; the answer is the file (to sort, or received). */
  app.post('/api/firm/v1/files/:id/complete', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/files/${params.data.id}/complete`,
      headers: {},
    };
    return send(req, reply, records, 'document', call);
  });

  /** AF12: the files the template rules could not place, newest first, with the rules' best guess. */
  app.get('/api/firm/v1/files/sort-queue', async (req, reply) => {
    const query = SortQueueQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query.data)) {
      if (value !== undefined) search.set(key, String(value));
    }
    const suffix = search.size > 0 ? `?${search.toString()}` : '';
    const call: RecordCall = { method: 'GET', path: `/v1/files/sort-queue${suffix}`, headers: {} };
    return send(req, reply, records, 'document', call);
  });

  /** AF12: a person gives a kind to a file in the sort queue (or corrects the rules); can teach a keyword. */
  app.post('/api/firm/v1/files/:id/sort', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = SortBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    if (!body.success || !ifMatch) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/files/${params.data.id}/sort`,
      body: body.data,
      headers: { 'if-match': ifMatch },
    };
    return send(req, reply, records, 'document', call);
  });

  app.get('/api/firm/v1/timesheets/:memberId/:week', async (req, reply) => {
    const params = TimesheetParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const { memberId, week } = params.data;
    const call: RecordCall = {
      method: 'GET',
      path: `/v1/timesheets/${memberId}/${week}`,
      headers: {},
    };
    return send(req, reply, records, 'work', call);
  });

  app.post('/api/firm/v1/timesheets/:memberId/:week/:action', async (req, reply) => {
    const params = TimesheetActionParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const ifMatch = ifMatchOf(req);
    if (!ifMatch) return invalid(req, reply);
    const { memberId, week, action } = params.data;
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/timesheets/${memberId}/${week}/${action}`,
      headers: { 'if-match': ifMatch },
      // work-service requires the (comment) body of a send-back; the BFF contract carries no comment yet
      ...(action === 'sendback' ? { body: {} } : {}),
    };
    return send(req, reply, records, 'work', call);
  });
}

function registerAmlRoutes(app: FastifyInstance, records: RecordProxy) {
  app.put('/api/firm/v1/aml-files/:id/answers', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AmlAnswersBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    if (!body.success || !ifMatch) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: `/v1/aml-files/${params.data.id}/answers`,
      body: body.data,
      headers: { 'if-match': ifMatch },
    };
    return send(req, reply, records, 'compliance', call);
  });

  app.put('/api/firm/v1/aml-files/:id/checks/:key', async (req, reply) => {
    const params = AmlCheckParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AmlCheckBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    if (!body.success || !ifMatch) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: `/v1/aml-files/${params.data.id}/checks/${params.data.key}`,
      body: body.data,
      headers: { 'if-match': ifMatch },
    };
    return send(req, reply, records, 'compliance', call);
  });

  app.post('/api/firm/v1/aml-files/:id/owners', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AmlOwnerBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    const key = keyHeaders(req);
    if (!body.success || !ifMatch || !key) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/aml-files/${params.data.id}/owners`,
      body: body.data,
      headers: { ...key, 'if-match': ifMatch },
    };
    return send(req, reply, records, 'compliance', call);
  });

  /** V23: the firm file is marked confidential (`aml_evidence`) in document-service first, then referenced. */
  app.post('/api/firm/v1/aml-files/:id/documents', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AmlDocumentBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    const key = keyHeaders(req);
    if (!body.success || !ifMatch || !key) return invalid(req, reply);
    const headers = { ...key, 'if-match': ifMatch };
    return upstreamOr502(req, reply, () =>
      attachAmlEvidence(records, callerOf(req).token, params.data.id, body.data, headers),
    );
  });

  /** Removes the reference only: the file stays confidential (document-service refuses to lift `aml_evidence`). */
  app.delete('/api/firm/v1/aml-files/:id/documents/:documentId', async (req, reply) => {
    const params = AmlDocumentParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const ifMatch = ifMatchOf(req);
    if (!ifMatch) return invalid(req, reply);
    const call: RecordCall = {
      method: 'DELETE',
      path: `/v1/aml-files/${params.data.id}/documents/${params.data.documentId}`,
      headers: { 'if-match': ifMatch },
    };
    return send(req, reply, records, 'compliance', call);
  });
}

/**
 * How long an AML file is kept (a partner's decision: a later date, a hold) and its earlier review rounds. Passed on
 * to compliance-service, which checks the permission; nothing here is recorded or sent anywhere else.
 */
function registerAmlRetentionRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/aml-files/:id/rounds', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const path = `/v1/aml-files/${params.data.id}/rounds`;
    const call: RecordCall = { method: 'GET', path, headers: {} };
    return send(req, reply, records, 'compliance', call);
  });

  app.put('/api/firm/v1/aml-files/:id/retention', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AmlRetentionBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    if (!body.success || !ifMatch) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: `/v1/aml-files/${params.data.id}/retention`,
      body: body.data,
      headers: { 'if-match': ifMatch },
    };
    return send(req, reply, records, 'compliance', call);
  });

  app.put('/api/firm/v1/aml-files/:id/hold', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = AmlHoldBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    if (!body.success || !ifMatch) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: `/v1/aml-files/${params.data.id}/hold`,
      body: body.data,
      headers: { 'if-match': ifMatch },
    };
    return send(req, reply, records, 'compliance', call);
  });

  app.delete('/api/firm/v1/aml-files/:id/hold', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const ifMatch = ifMatchOf(req);
    if (!ifMatch) return invalid(req, reply);
    const call: RecordCall = {
      method: 'DELETE',
      path: `/v1/aml-files/${params.data.id}/hold`,
      headers: { 'if-match': ifMatch },
    };
    return send(req, reply, records, 'compliance', call);
  });
}

/** AF09: send the client a reminder now (work-service counts it and asks notification-service; the flag is the service's). */
function registerRequestRoutes(app: FastifyInstance, records: RecordProxy) {
  app.post('/api/firm/v1/requests/:id/remind', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/requests/${params.data.id}/remind`,
      headers: {},
    };
    return send(req, reply, records, 'work', call);
  });
}

/** V50: a credit or debit note; `If-Match` and `Idempotency-Key` are required, billing-service decides the rest. */
function registerNoteRoute(
  app: FastifyInstance,
  records: RecordProxy,
  notes: 'credit-notes' | 'debit-notes',
  schema: typeof CreditNoteBody | typeof DebitNoteBody,
) {
  app.post(`/api/firm/v1/invoices/:id/${notes}`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = schema.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    const key = keyHeaders(req);
    if (!body.success || !ifMatch || !key?.['idempotency-key']) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/invoices/${params.data.id}/${notes}`,
      body: body.data,
      headers: { ...key, 'if-match': ifMatch },
    };
    return send(req, reply, records, 'billing', call);
  });
}

function registerInvoiceRoutes(app: FastifyInstance, records: RecordProxy) {
  app.post('/api/firm/v1/invoices/:id/payments', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = PaymentBody.safeParse(req.body);
    const ifMatch = ifMatchOf(req);
    const key = keyHeaders(req);
    if (!body.success || !ifMatch || !key) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/invoices/${params.data.id}/payments`,
      body: body.data,
      headers: { ...key, 'if-match': ifMatch },
    };
    return send(req, reply, records, 'billing', call);
  });

  // AF40: the firm's billing settings (payment term, overdue days, pause work on overdue clients, direct-debit notice)
  app.get('/api/firm/v1/billing-settings', async (req, reply) =>
    send(req, reply, records, 'billing', { method: 'GET', path: '/v1/settings', headers: {} }),
  );

  app.put('/api/firm/v1/billing-settings', async (req, reply) => {
    const body = BillingSettingsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const call: RecordCall = { method: 'PUT', path: '/v1/settings', body: body.data, headers: {} };
    return send(req, reply, records, 'billing', call);
  });

  registerNoteRoute(app, records, 'credit-notes', CreditNoteBody);
  registerNoteRoute(app, records, 'debit-notes', DebitNoteBody);

  app.post('/api/firm/v1/invoices/:id/remind', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/invoices/${params.data.id}/remind`,
      headers: {},
    };
    return send(req, reply, records, 'billing', call);
  });
}
