// TX29: the composed parts of the books: a statement handed over, the chart, a company's month and the firm's month.
import { afterEach, describe, expect, it } from 'vitest';
import type { AccountingApi } from '@taxfiller/api-types';
import type { RecordCall } from '../src/clients/records.js';
import type { BookChart, BookDesk, BookFirmMonth } from '../src/services/bookMonths.js';
import {
  BANK_ACCOUNT,
  IBAN,
  IBAN_2,
  MONTH_ID,
  STATEMENT,
  account,
  bookMonth,
  corporateLayout,
  journalEntry,
  monthView,
  movement,
  statementFile,
  statementRecord,
} from './bookFixtures.js';
import { OpenApiContract } from './contract/openapi.js';
import { CLIENT, CSRF, KEY, cookie, firmApp, page, type FirmApp } from './firmHarness.js';
import { ENTITY, ENTITY_2, PERIOD, period, profile } from './vatFixtures.js';

type Import = AccountingApi.components['schemas']['BankStatementImport'];

const contract = new OpenApiContract('bff-firm.yaml');
const base = '/api/firm/v1/books';
const FILE = `document GET /v1/files/${STATEMENT}`;
const READ = `document GET /v1/files/${STATEMENT}/statement`;
const STORE = 'accounting POST /v1/books/bank-movements';
const DENIED = { type: 'x', title: 't', status: 403, code: 'permission_missing' };

let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const get = (url: string) =>
  ctx.app.inject({ method: 'GET', url: `${base}${url}`, headers: { cookie } });
const ok = (key: string, body: unknown) => {
  ctx.upstream.answers[key] = { status: 200, body };
};
const callsOf = (path: string): RecordCall[] =>
  ctx.upstream.seen.map((s) => s.call).filter((c) => c.path.split('?')[0] === path);

const take = (over: object = {}) =>
  ctx.app.inject({
    method: 'POST',
    url: `${base}/bank-statements`,
    headers: { cookie, 'x-csrf-token': CSRF, 'idempotency-key': KEY },
    payload: { entityId: ENTITY, accountId: BANK_ACCOUNT, fileId: STATEMENT, ...over },
  });
const stored = () => callsOf('/v1/books/bank-movements').map((c) => c.body as Import);

describe('handing a statement to the books', () => {
  it('sends the movements with their places in the file and leaves out those of zero', async () => {
    ctx = await firmApp();
    ok(FILE, statementRecord());
    ok(READ, statementFile({ [IBAN]: ['120.00', '0.00', '-15.50'] }));
    ok(STORE, { created: 1, known: 1 });
    const res = await take();
    contract.check('post', '/api/firm/v1/books/bank-statements', res);
    expect(res.json()).toEqual({ created: 1, known: 1, withoutAmount: 1 });
    expect(stored()[0]).toMatchObject({
      entityId: ENTITY,
      accountId: BANK_ACCOUNT,
      statementId: STATEMENT,
      movements: [
        { position: 0, amount: '120.00', bookingDate: '2026-11-06' },
        { position: 2, amount: '-15.50' },
      ],
    });
  });

  it('keeps the place of a movement whichever account of the file is asked for', async () => {
    ctx = await firmApp();
    ok(FILE, statementRecord('booked'));
    ok(READ, statementFile({ [IBAN]: ['1.00', '2.00'], [IBAN_2]: ['3.00'] }));
    ok(STORE, { created: 1, known: 0 });
    const several = await take();
    expect(several.statusCode).toBe(422);
    expect(several.json()).toMatchObject({ code: 'statement_accounts_differ' });
    expect((await take({ iban: IBAN_2 })).statusCode).toBe(200);
    expect(stored()[0]?.movements).toMatchObject([{ position: 2, amount: '3.00' }]);
  });

  it('sends a long statement in parts, each with a key of its own that a retry repeats', async () => {
    ctx = await firmApp();
    ok(FILE, statementRecord());
    ok(READ, statementFile({ [IBAN]: Array.from({ length: 1001 }, () => '1.00') }));
    ok(STORE, { created: 500, known: 0 });
    expect((await take()).json()).toMatchObject({ created: 1000 });
    await take();
    const keys = callsOf('/v1/books/bank-movements').map((c) => c.headers['idempotency-key']);
    expect(stored().map((b) => b.movements.length)).toEqual([1000, 1, 1000, 1]);
    expect(keys[0]).toBe(KEY);
    expect(keys[1]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(keys.slice(2)).toEqual(keys.slice(0, 2));
  });

  it.each([
    ['not_a_statement', 422, statementRecord('reviewed', { kind: 'other' })],
    ['statement_other_company', 422, statementRecord('reviewed', { entityId: ENTITY_2 })],
    ['statement_not_reviewed', 409, statementRecord('received')],
  ])('answers %s and stores nothing', async (code, status, file) => {
    ctx = await firmApp();
    ok(FILE, file);
    const res = await take();
    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ status, code });
    expect(ctx.upstream.seen).toHaveLength(1);
  });

  it('says so when there is nothing in it, and passes on the refusals of both services', async () => {
    ctx = await firmApp();
    ok(FILE, statementRecord());
    ok(READ, statementFile({ [IBAN]: ['0.00'] }));
    expect((await take()).json()).toMatchObject({ code: 'statement_empty' });
    ok(READ, statementFile({ [IBAN]: ['1.00'] }));
    ctx.upstream.answers[STORE] = { status: 403, body: DENIED };
    expect((await take()).json()).toMatchObject(DENIED);
    ctx.upstream.answers[READ] = {
      status: 404,
      body: { ...DENIED, status: 404, code: 'not_found' },
    };
    expect((await take()).statusCode).toBe(404);
  });
});

describe('the whole chart', () => {
  it('reads every page and labels the accounts', async () => {
    ctx = await firmApp();
    const before = ctx.upstream.call.bind(ctx.upstream);
    ctx.upstream.call = (service, token, call) => {
      const second = call.path.includes('cursor=next');
      ok('accounting GET /v1/books/accounts', {
        items: [account({ code: second ? '503' : '411' })],
        nextCursor: second ? null : 'next',
      });
      return before(service, token, call);
    };
    const res = await get(`/chart?entity=${ENTITY}`);
    contract.check('get', '/api/firm/v1/books/chart', res);
    const chart = res.json<BookChart>();
    expect(chart.items.map((a) => a.data.code)).toEqual(['411', '503']);
    expect(chart.items[0]?.status).toMatchObject({ label: 'Активна' });
    expect(chart.truncated).toBe(false);
  });
});

/** Every list of the desk and the firm's month is empty unless a test says more. */
function emptyBooks() {
  for (const list of ['accounts', 'months', 'entries', 'bank-movements'])
    ok(`accounting GET /v1/books/${list}`, page([]));
  ok('accounting GET /v1/vat/periods', page([]));
  ok('accounting GET /v1/payroll/runs', page([]));
  ok('accounting GET /v1/accounting-profiles', page([profile()]));
  ok('practice GET /v1/entities', page([]));
}

describe('a company and its month', () => {
  it('says what is missing and where entries can come from', async () => {
    ctx = await firmApp();
    emptyBooks();
    ok('accounting GET /v1/books/months', page([bookMonth()]));
    ok(`accounting GET /v1/books/months/${MONTH_ID}/view`, monthView());
    ok('accounting GET /v1/vat/periods', page([period()]));
    ok('accounting GET /v1/books/entries', page([journalEntry()]));
    const res = await get(`/companies/${ENTITY}/months/2026-11`);
    contract.check('get', '/api/firm/v1/books/companies/{entityId}/months/{period}', res);
    expect(res.json<BookDesk>()).toMatchObject({
      month: { id: MONTH_ID, status: { label: 'В работа' } },
      checklist: [{ count: 2, blocking: true }],
      balanced: true,
      vat: { id: PERIOD },
      payrollVisible: true,
      payroll: null,
      drafts: 1,
      bankOpen: 0,
    });
    expect(callsOf('/v1/books/entries')[0]?.path).toContain('from=2026-11-01&to=2026-11-30');
  });

  it('says nothing about payroll to who may not read it, and guesses no number', async () => {
    ctx = await firmApp();
    emptyBooks();
    ctx.upstream.answers['accounting GET /v1/payroll/runs'] = { status: 403, body: DENIED };
    ctx.upstream.answers['accounting GET /v1/books/entries'] = 'throw';
    const res = await get(`/companies/${ENTITY}/months/2026-11`);
    expect(res.json<BookDesk>()).toMatchObject({
      month: null,
      checklist: null,
      payrollVisible: false,
      payroll: null,
      drafts: null,
    });
  });
});

describe('one month across the firm', () => {
  it('has a row per company with a profile, started or not, in a fixed number of calls', async () => {
    ctx = await firmApp();
    emptyBooks();
    ok('accounting GET /v1/accounting-profiles', page([profile(), profile(ENTITY_2)]));
    ok('accounting GET /v1/books/accounts', page([account({ role: 'result', code: '123' })]));
    ok('accounting GET /v1/books/months', page([bookMonth(), bookMonth('2026-10')]));
    ok('accounting GET /v1/books/entries', page([journalEntry()]));
    ok('accounting GET /v1/books/bank-movements', page([movement()]));
    const res = await get('/firm-months/2026-11');
    contract.check('get', '/api/firm/v1/books/firm-months/{period}', res);
    expect(res.json<BookFirmMonth>()).toMatchObject({
      period: '2026-11',
      truncated: false,
      items: [
        // the fake answers both states a movement can wait in with the same one
        {
          entityId: ENTITY,
          clientId: CLIENT,
          started: true,
          monthId: MONTH_ID,
          drafts: 1,
          bankOpen: 2,
        },
        { entityId: ENTITY_2, started: false, monthId: null, status: null, drafts: 0, bankOpen: 0 },
      ],
    });
    expect(ctx.upstream.seen).toHaveLength(7);
  });

  it('is refused when the books are, and a wrong month is not found', async () => {
    ctx = await firmApp();
    emptyBooks();
    ctx.upstream.answers['accounting GET /v1/books/accounts'] = { status: 403, body: DENIED };
    expect((await get('/firm-months/2026-11')).json()).toMatchObject(DENIED);
    expect((await get('/firm-months/2026-13')).statusCode).toBe(404);
  });
});

describe('the tax categories of a year', () => {
  it('come from the rule pack, and are unknown when it does not answer', async () => {
    ctx = await firmApp();
    ok('taxengine GET /v1/BG/2026/corporate/layout', corporateLayout);
    const res = await get('/asset-categories?year=2026');
    contract.check('get', '/api/firm/v1/books/asset-categories', res);
    expect(res.json()).toMatchObject({ known: true, items: [{ code: 'IV', percent: '50' }, {}] });
    ctx.upstream.answers['taxengine GET /v1/BG/2027/corporate/layout'] = 'throw';
    expect((await get('/asset-categories?year=2027')).json()).toEqual({
      year: 2027,
      known: false,
      packVersion: null,
      items: [],
    });
  });
});
