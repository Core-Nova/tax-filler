import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { UpstreamResponse } from '../upstream.js';
import { AccountingSettingsBody, OnDayQuery, ProfileListQuery } from '../schemas/firmAccounting.js';
import {
  HistoryQuery,
  IdempotencyKey,
  IfMatch,
  RecordBody,
  RecordIdParams,
  TransitionBody,
} from '../schemas/firm.js';
import type { ScreenOutcome } from '../services/firmScreens.js';
import { passCall, withLabels, type RecordCall, type RecordProxy } from '../services/records.js';
import { getCall, slowCall, type QueryValues } from '../services/vatCalls.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, passThrough, problem, upstreamFailure } from './problem.js';

const MERGE_PATCH = 'application/merge-patch+json';

/** The record lists of accounting-service that get labels: the prefix in the copy catalogue. */
export type AccountingCopy =
  | 'accounting-profiles'
  | 'vat-periods'
  | 'vat-entries'
  | 'payroll-people'
  | 'payroll-contracts'
  | 'payroll-absences'
  | 'payroll-civil-payments'
  | 'payroll-runs'
  | 'corporate-years'
  | 'book-accounts'
  | 'book-entries'
  | 'book-assets'
  | 'book-periods'
  | 'bank-movements';

/** One record list of accounting-service: the path under `/v1`, its labels and what the service lets a member do. */
export interface AccountingRecords {
  /** `/v1/vat/entries`; the browser asks the same path under `/api/firm`. */
  path: string;
  copy: AccountingCopy;
  listQuery: z.ZodType<QueryValues, z.ZodTypeDef, unknown>;
  /** False: the records of this list have no moves, the service has no such route. */
  moves?: boolean;
  /** A move of this record asks tax-engine for the whole month first. */
  slowMoves?: boolean;
  /** Whether the service lets a record of this list be deleted. */
  deletable?: boolean;
  /** False for a record a person never edits field by field (a book month, a bank movement). */
  editable?: boolean;
  /** The caller registers create, read and moves itself: their answers have another shape than the record. */
  ownRoutes?: boolean;
}

export const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** Sends a composed answer, the refusal of a read it needs, or 502/504 when a service did not answer. */
export async function sendComposed<T>(
  req: FastifyRequest,
  reply: FastifyReply,
  work: () => Promise<ScreenOutcome<T>>,
) {
  try {
    const outcome = await work();
    if (!outcome.ok) return await passThrough(req, reply, outcome.response);
    return await reply.code(200).send(outcome.value);
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
    return upstreamFailure(req, reply, e);
  }
}

/** One call to accounting-service with the member's token; records come back with labels, problems unchanged. */
export function sendAccounting(
  req: FastifyRequest,
  reply: FastifyReply,
  records: RecordProxy,
  call: RecordCall,
  copy?: AccountingCopy,
) {
  return upstreamOr502(req, reply, async (): Promise<UpstreamResponse> => {
    const caller = callerOf(req);
    const res = await passCall(records, 'accounting', caller.token, call);
    if (!copy || res.status >= 400) return res;
    return { ...res, body: withLabels(res.body, copy, caller.language) };
  });
}

/** The `If-Match` to pass on: absent goes through (the service answers 428), an unreadable one is `null` (400). */
export function versionOf(req: FastifyRequest): Record<string, string> | null {
  const header = req.headers['if-match'];
  if (header === undefined) return {};
  const parsed = IfMatch.safeParse(header);
  return parsed.success ? { 'if-match': parsed.data } : null;
}

function registerReads(app: FastifyInstance, records: RecordProxy, kind: AccountingRecords) {
  const base = `/api/firm${kind.path}`;
  app.get(base, async (req, reply) => {
    const query = kind.listQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendAccounting(req, reply, records, getCall(kind.path, query.data), kind.copy);
  });

  app.get(`${base}/:id/history`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = HistoryQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const call = getCall(`${kind.path}/${params.data.id}/history`, query.data);
    return sendAccounting(req, reply, records, call);
  });
}

function registerRecord(app: FastifyInstance, records: RecordProxy, kind: AccountingRecords) {
  app.get(`/api/firm${kind.path}/:id`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call = getCall(`${kind.path}/${params.data.id}`);
    return sendAccounting(req, reply, records, call, kind.copy);
  });
}

function registerCreate(app: FastifyInstance, records: RecordProxy, kind: AccountingRecords) {
  app.post(`/api/firm${kind.path}`, async (req, reply) => {
    const key = IdempotencyKey.safeParse(req.headers['idempotency-key']);
    const body = RecordBody.safeParse(req.body);
    if (!key.success || !body.success) return invalid(req, reply);
    const headers = { 'idempotency-key': key.data };
    const call: RecordCall = { method: 'POST', path: kind.path, body: body.data, headers };
    return sendAccounting(req, reply, records, call, kind.copy);
  });
}

function registerEdit(app: FastifyInstance, records: RecordProxy, kind: AccountingRecords) {
  app.patch(`/api/firm${kind.path}/:id`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = RecordBody.safeParse(req.body);
    const version = versionOf(req);
    if (!body.success || !version) return invalid(req, reply);
    const headers = { ...version, 'content-type': MERGE_PATCH };
    const path = `${kind.path}/${params.data.id}`;
    const call: RecordCall = { method: 'PATCH', path, body: body.data, headers };
    return sendAccounting(req, reply, records, call, kind.copy);
  });
}

function registerMoves(app: FastifyInstance, records: RecordProxy, kind: AccountingRecords) {
  app.post(`/api/firm${kind.path}/:id/transitions`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = TransitionBody.safeParse(req.body);
    const headers = versionOf(req);
    if (!body.success || !headers) return invalid(req, reply);
    const path = `${kind.path}/${params.data.id}/transitions`;
    const call: RecordCall = { method: 'POST', path, body: body.data, headers };
    return sendAccounting(req, reply, records, kind.slowMoves ? slowCall(call) : call, kind.copy);
  });
}

function registerDelete(app: FastifyInstance, records: RecordProxy, kind: AccountingRecords) {
  app.delete(`/api/firm${kind.path}/:id`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const headers = versionOf(req);
    if (!headers) return invalid(req, reply);
    const path = `${kind.path}/${params.data.id}`;
    return sendAccounting(req, reply, records, { method: 'DELETE', path, headers });
  });
}

/** The record routes of one list of accounting-service: list, read, history, create, edit and, where it has them, move and delete. */
export function registerAccountingRecords(
  app: FastifyInstance,
  records: RecordProxy,
  kind: AccountingRecords,
) {
  registerReads(app, records, kind);
  if (kind.editable !== false) registerEdit(app, records, kind);
  if (kind.deletable) registerDelete(app, records, kind);
  if (kind.ownRoutes) return;
  registerRecord(app, records, kind);
  registerCreate(app, records, kind);
  if (kind.moves !== false) registerMoves(app, records, kind);
}

function registerSettingsRoutes(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/accounting-settings', async (req, reply) =>
    sendAccounting(req, reply, records, getCall('/v1/accounting-settings')),
  );

  app.put('/api/firm/v1/accounting-settings', async (req, reply) => {
    const body = AccountingSettingsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = '/v1/accounting-settings';
    const call: RecordCall = { method: 'PUT', path, body: body.data, headers: {} };
    return sendAccounting(req, reply, records, call);
  });
}

/**
 * The accounting profile of a client's entity and the firm's accounting settings (TX15, flag `firm.accounting`, decided
 * by accounting-service: 404 while off). Passed on with the member's token; the service decides `accounting.*` on the
 * client, writes the decision record and its problems come back unchanged. Nothing of a profile is logged.
 */
export function registerFirmAccountingRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerAccountingRecords(app, records, {
    path: '/v1/accounting-profiles',
    copy: 'accounting-profiles',
    listQuery: ProfileListQuery,
  });
  app.get('/api/firm/v1/accounting-profiles/:id/on', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const query = OnDayQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const call = getCall(`/v1/accounting-profiles/${params.data.id}/on`, query.data);
    return sendAccounting(req, reply, records, call);
  });
  registerSettingsRoutes(app, records);
}
