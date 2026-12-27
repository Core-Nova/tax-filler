import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import {
  BankMovementListQuery,
  BookAccountListQuery,
  BookAssetListQuery,
  BookCategoriesQuery,
  BookChartQuery,
  BookCompanyMonthParams,
  BookCompanyQuery,
  BookEntryListQuery,
  BookFirmMonthParams,
  BookLedgerQuery,
  BookOpenItemsQuery,
  BookPeriodListQuery,
  BookRuleParams,
  BookSpanQuery,
  BookStatementBody,
  BookYearQuery,
} from '../schemas/firmBooks.js';
import { IdempotencyKey, RecordBody, RecordIdParams } from '../schemas/firm.js';
import { assetCategories } from '../services/bookCategories.js';
import { BookMonthService } from '../services/bookMonths.js';
import { BookStatementService } from '../services/bookStatements.js';
import { passCall, withLabels, type RecordCall, type RecordProxy } from '../services/records.js';
import { getCall, slowCall, type QueryValues } from '../services/vatCalls.js';
import {
  notFound,
  registerAccountingRecords,
  sendAccounting,
  sendComposed,
  versionOf,
  type AccountingRecords,
} from './firmAccounting.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid } from './problem.js';

const BASE = '/api/firm';

/** Sends a call whose answer holds a record under [part] (a movement's view, a month's view) and labels that record. */
function sendView(
  req: FastifyRequest,
  reply: FastifyReply,
  records: RecordProxy,
  call: RecordCall,
  record: { part: string; copy: AccountingRecords['copy'] },
) {
  return upstreamOr502(req, reply, async () => {
    const caller = callerOf(req);
    const res = await passCall(records, 'accounting', caller.token, call);
    if (res.status !== 200) return res;
    const view = res.body as Record<string, unknown>;
    const labelled = withLabels(view[record.part], record.copy, caller.language);
    return { ...res, body: { ...view, [record.part]: labelled } };
  });
}

/** A read whose query goes along as checked. */
function registerRead(
  app: FastifyInstance,
  records: RecordProxy,
  path: string,
  shape: z.ZodType<QueryValues, z.ZodTypeDef, unknown>,
) {
  app.get(`${BASE}${path}`, async (req, reply) => {
    const query = shape.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendAccounting(req, reply, records, slowCall(getCall(path, query.data)));
  });
}

/** The lists of the books that follow the record pattern. */
function registerBookRecords(app: FastifyInstance, records: RecordProxy) {
  registerAccountingRecords(app, records, {
    path: '/v1/books/accounts',
    copy: 'book-accounts',
    listQuery: BookAccountListQuery,
    deletable: true,
  });
  registerAccountingRecords(app, records, {
    path: '/v1/books/entries',
    copy: 'book-entries',
    listQuery: BookEntryListQuery,
    deletable: true,
  });
  registerAccountingRecords(app, records, {
    path: '/v1/books/assets',
    copy: 'book-assets',
    listQuery: BookAssetListQuery,
    deletable: true,
  });
  const period = { copy: 'book-periods', listQuery: BookPeriodListQuery, deletable: true } as const;
  registerAccountingRecords(app, records, {
    ...period,
    path: '/v1/books/months',
    slowMoves: true,
    editable: false,
  });
  registerAccountingRecords(app, records, { ...period, path: '/v1/books/years', slowMoves: true });
}

function registerChartRoutes(app: FastifyInstance, records: RecordProxy) {
  app.post(`${BASE}/v1/books/accounts/start`, async (req, reply) => {
    const body = BookCompanyQuery.strict().safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = '/v1/books/accounts/start';
    const call: RecordCall = { method: 'POST', path, body: body.data, headers: {} };
    return sendAccounting(req, reply, records, slowCall(call));
  });

  app.post(`${BASE}/v1/books/entries/:id/reversal`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = RecordBody.safeParse(req.body);
    const headers = versionOf(req);
    if (!body.success || !headers) return invalid(req, reply);
    const path = `/v1/books/entries/${params.data.id}/reversal`;
    const call: RecordCall = { method: 'POST', path, body: body.data, headers };
    return sendAccounting(req, reply, records, call, 'book-entries');
  });
}

function registerPostingRoutes(app: FastifyInstance, records: RecordProxy) {
  registerRead(app, records, '/v1/books/posting-rules', BookCompanyQuery);

  app.put(`${BASE}/v1/books/posting-rules/:rule`, async (req, reply) => {
    const params = BookRuleParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = RecordBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const path = `/v1/books/posting-rules/${params.data.rule}`;
    const call: RecordCall = { method: 'PUT', path, body: body.data, headers: {} };
    return sendAccounting(req, reply, records, call);
  });

  app.post(`${BASE}/v1/books/proposals`, async (req, reply) => {
    const key = IdempotencyKey.safeParse(req.headers['idempotency-key']);
    const body = RecordBody.safeParse(req.body);
    if (!key.success || !body.success) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: '/v1/books/proposals',
      body: body.data,
      headers: { 'idempotency-key': key.data },
    };
    return upstreamOr502(req, reply, async () => {
      const caller = callerOf(req);
      const res = await passCall(records, 'accounting', caller.token, slowCall(call));
      if (res.status !== 200) return res;
      const made = res.body as { entries: unknown[] };
      const entries = made.entries.map((e) => withLabels(e, 'book-entries', caller.language));
      return { ...res, body: { ...made, entries } };
    });
  });
}

const MOVEMENT = { part: 'movement', copy: 'bank-movements' } as const;

/** One movement: its view with the matches, what it may pay, and a person's decisions about it. */
function registerMovementRoutes(app: FastifyInstance, records: RecordProxy) {
  const one = `${BASE}/v1/books/bank-movements/:id`;
  app.get(one, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call = getCall(`/v1/books/bank-movements/${params.data.id}`);
    return sendView(req, reply, records, call, MOVEMENT);
  });

  app.get(`${one}/suggestions`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call = getCall(`/v1/books/bank-movements/${params.data.id}/suggestions`);
    return sendAccounting(req, reply, records, call);
  });

  app.post(`${one}/matches`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const key = IdempotencyKey.safeParse(req.headers['idempotency-key']);
    const body = RecordBody.safeParse(req.body);
    const version = versionOf(req);
    if (!key.success || !body.success || !version) return invalid(req, reply);
    const path = `/v1/books/bank-movements/${params.data.id}/matches`;
    const headers = { ...version, 'idempotency-key': key.data };
    const call: RecordCall = { method: 'POST', path, body: body.data, headers };
    return sendView(req, reply, records, call, MOVEMENT);
  });

  for (const command of ['undo', 'transitions'] as const) {
    app.post(`${one}/${command}`, async (req, reply) => {
      const params = RecordIdParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const body = RecordBody.safeParse(req.body);
      const headers = versionOf(req);
      if (!body.success || !headers) return invalid(req, reply);
      const path = `/v1/books/bank-movements/${params.data.id}/${command}`;
      const call: RecordCall = { method: 'POST', path, body: body.data, headers };
      return sendView(req, reply, records, call, MOVEMENT);
    });
  }
}

function registerBankRoutes(app: FastifyInstance, records: RecordProxy) {
  registerAccountingRecords(app, records, {
    path: '/v1/books/bank-movements',
    copy: 'bank-movements',
    listQuery: BankMovementListQuery,
    deletable: true,
    editable: false,
    ownRoutes: true,
  });
  registerMovementRoutes(app, records);

  const statements = new BookStatementService(records.upstream);
  app.post(`${BASE}/v1/books/bank-statements`, async (req, reply) => {
    const key = IdempotencyKey.safeParse(req.headers['idempotency-key']);
    const body = BookStatementBody.safeParse(req.body);
    if (!key.success || !body.success) return invalid(req, reply);
    const { token } = callerOf(req);
    return sendComposed(req, reply, () => statements.take(token, body.data, key.data));
  });
}

function registerPeriodViews(app: FastifyInstance, records: RecordProxy) {
  for (const kind of ['months', 'years'] as const) {
    app.get(`${BASE}/v1/books/${kind}/:id/view`, async (req, reply) => {
      const params = RecordIdParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const call = slowCall(getCall(`/v1/books/${kind}/${params.data.id}/view`));
      return sendView(req, reply, records, call, { part: 'period', copy: 'book-periods' });
    });

    app.get(`${BASE}/v1/books/${kind}/:id/snapshots`, async (req, reply) => {
      const params = RecordIdParams.safeParse(req.params);
      if (!params.success) return notFound(req, reply);
      const call = getCall(`/v1/books/${kind}/${params.data.id}/snapshots`);
      return sendAccounting(req, reply, records, call);
    });
  }
}

/** The composed reads: a whole chart, a company's month, the firm's month and the tax categories of an asset. */
function registerComposedReads(app: FastifyInstance, records: RecordProxy) {
  const months = new BookMonthService(records.upstream);
  app.get(`${BASE}/v1/books/chart`, async (req, reply) => {
    const query = BookChartQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return sendComposed(req, reply, () => months.chart(callerOf(req), query.data.entity));
  });

  app.get(`${BASE}/v1/books/companies/:entityId/months/:period`, async (req, reply) => {
    const params = BookCompanyMonthParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const { entityId, period } = params.data;
    return sendComposed(req, reply, () => months.ofCompany(callerOf(req), entityId, period));
  });

  app.get(`${BASE}/v1/books/firm-months/:period`, async (req, reply) => {
    const params = BookFirmMonthParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return sendComposed(req, reply, () => months.ofFirm(callerOf(req), params.data.period));
  });

  app.get(`${BASE}/v1/books/asset-categories`, async (req, reply) => {
    const query = BookCategoriesQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const { token } = callerOf(req);
    const answer = await assetCategories(records.upstream, token, query.data.year);
    return reply.code(200).send(answer);
  });
}

/**
 * The double-entry books of client companies (TX29, flag `firm.bookkeeping`, decided by accounting-service: 404 while
 * off): accounts, journal, posting rules and proposals, bank movements, fixed assets, months, years and the reports,
 * passed on with the member's token, and a few composed reads. accounting-service decides every permission and every
 * rule. Nothing of the books is cached or logged.
 */
export function registerFirmBookRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerBookRecords(app, records);
  registerChartRoutes(app, records);
  registerPostingRoutes(app, records);
  registerBankRoutes(app, records);
  registerPeriodViews(app, records);
  registerComposedReads(app, records);
  registerRead(app, records, '/v1/books/trial-balance', BookSpanQuery);
  registerRead(app, records, '/v1/books/ledger', BookLedgerQuery);
  registerRead(app, records, '/v1/books/open-items', BookOpenItemsQuery);
  registerRead(app, records, '/v1/books/year-figures', BookYearQuery);

  app.get(`${BASE}/v1/books/assets/:id/plan`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const call = slowCall(getCall(`/v1/books/assets/${params.data.id}/plan`));
    return sendAccounting(req, reply, records, call);
  });
}
