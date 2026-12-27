// TX29: the books of a client company passed to accounting-service: records, moves, postings, bank and reports.
import { afterEach, describe, expect, it } from 'vitest';
import {
  ASSET,
  BANK_ACCOUNT,
  CUSTOMERS,
  ENTRY_ID,
  MONTH_ID,
  MOVEMENT,
  account,
  asset,
  bookMonth,
  journalEntry,
  monthView,
  movement,
  movementView,
} from './bookFixtures.js';
import { OpenApiContract } from './contract/openapi.js';
import { CSRF, KEY, cookie, firmApp, memberToken, page, type FirmApp } from './firmHarness.js';
import { ENTITY } from './vatFixtures.js';

const contract = new OpenApiContract('bff-firm.yaml');
const base = '/api/firm/v1/books';
const V2 = { 'if-match': '"2"' };
const NO_VERSION = { 'if-match': 'latest' };

let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const get = (url: string, headers: Record<string, string> = { cookie }) =>
  ctx.app.inject({ method: 'GET', url: `${base}${url}`, headers });
const send = (
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
  headers: Record<string, string> = {},
) =>
  ctx.app.inject({
    method,
    url: `${base}${url}`,
    headers: { cookie, 'x-csrf-token': CSRF, ...headers },
    ...(payload ? { payload } : {}),
  });
const answer = (path: string, body: unknown, status = 200) => {
  ctx.upstream.answers[`accounting ${path}`] = { status, body };
};
const lastCall = () => ctx.upstream.seen.at(-1);

describe('the lists of the books', () => {
  it.each([
    ['accounts', () => account(), 'Активна', `entity=${ENTITY}&type=asset&q=41`],
    [
      'entries',
      () => journalEntry(),
      'Чернова',
      `entity=${ENTITY}&source=vat_entry&from=2026-11-01`,
    ],
    [
      'bank-movements',
      () => movement(),
      'Необработено',
      `entity=${ENTITY}&status=open&account=${BANK_ACCOUNT}`,
    ],
    ['assets', () => asset(), 'В употреба', `entity=${ENTITY}&status=active`],
    ['months', () => bookMonth(), 'В работа', `entity=${ENTITY}`],
    ['years', () => bookMonth('2026'), 'В работа', `entity=${ENTITY}`],
  ])(
    '%s: with the member token, only known filters, and a label',
    async (list, make, label, query) => {
      ctx = await firmApp();
      answer(`GET /v1/books/${list}`, page([make()], { open: 1 }));
      const res = await get(`/${list}?${query}&other=1`);
      contract.check('get', `/api/firm/v1/books/${list}`, res);
      expect(res.json<{ items: { status: { label: string } }[] }>().items[0]?.status.label).toBe(
        label,
      );
      expect(lastCall()).toMatchObject({
        service: 'accounting',
        token: memberToken,
        call: { path: `/v1/books/${list}?${query}` },
      });
    },
  );

  it('refuses an unknown filter value and passes on the 404 of a firm without the flag', async () => {
    ctx = await firmApp();
    expect((await get('/entries?source=guess')).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
    const off = { type: 'x', title: 't', status: 404, code: 'not_found' };
    answer(`GET /v1/books/entries/${ENTRY_ID}`, off, 404);
    const res = await get(`/entries/${ENTRY_ID}`);
    expect(res.json()).toMatchObject({ status: 404, code: 'not_found' });
  });
});

describe('entries', () => {
  const body = {
    entityId: ENTITY,
    entryDate: '2026-11-05',
    description: 'Наем',
    lines: [
      { accountId: CUSTOMERS, debit: '10.00' },
      { accountId: BANK_ACCOUNT, credit: '10.00' },
    ],
  };

  it('are created with a key and the CSRF token, and changed with the version read', async () => {
    ctx = await firmApp();
    answer('POST /v1/books/entries', journalEntry(), 201);
    expect((await send('POST', '/entries', body)).statusCode).toBe(400);
    const noToken = await ctx.app.inject({
      method: 'POST',
      url: `${base}/entries`,
      headers: { cookie, 'idempotency-key': KEY },
      payload: body,
    });
    expect(noToken.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
    const res = await send('POST', '/entries', body, { 'idempotency-key': KEY });
    contract.check('post', '/api/firm/v1/books/entries', res);
    expect(lastCall()?.call).toMatchObject({ body, headers: { 'idempotency-key': KEY } });

    answer(`PATCH /v1/books/entries/${ENTRY_ID}`, journalEntry());
    const patch = await send('PATCH', `/entries/${ENTRY_ID}`, { description: 'Наем 11' }, V2);
    expect(patch.statusCode).toBe(200);
    expect(lastCall()?.call.headers).toMatchObject({ 'if-match': '"2"' });
  });

  it('are posted, and taken back with a reason and a version', async () => {
    ctx = await firmApp();
    answer(`POST /v1/books/entries/${ENTRY_ID}/transitions`, journalEntry({}, 'posted'));
    const posted = await send('POST', `/entries/${ENTRY_ID}/transitions`, { to: 'posted' }, V2);
    expect(posted.json()).toMatchObject({ status: { key: 'posted', label: 'Осчетоводен' } });

    answer(
      `POST /v1/books/entries/${ENTRY_ID}/reversal`,
      journalEntry({ reversalOf: ENTRY_ID }, 'posted'),
      201,
    );
    const reason = { reason: 'Грешна сметка' };
    const unsound = await send('POST', `/entries/${ENTRY_ID}/reversal`, reason, NO_VERSION);
    expect(unsound.statusCode).toBe(400);
    const res = await send('POST', `/entries/${ENTRY_ID}/reversal`, reason, V2);
    contract.check('post', '/api/firm/v1/books/entries/{id}/reversal', res);
    expect(lastCall()?.call).toMatchObject({ body: reason, headers: { 'if-match': '"2"' } });
  });

  it('keep the refusal of the service with what it says', async () => {
    ctx = await firmApp();
    const problem = {
      type: 'x',
      title: 't',
      status: 409,
      code: 'record_locked',
      lockReason: 'books_closed',
    };
    answer(`POST /v1/books/entries/${ENTRY_ID}/transitions`, problem, 409);
    const res = await send('POST', `/entries/${ENTRY_ID}/transitions`, { to: 'posted' }, V2);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'record_locked', lockReason: 'books_closed' });
  });
});

describe('proposals and posting rules', () => {
  it('labels the drafts, keeps what was skipped and gives a computation time', async () => {
    ctx = await firmApp();
    const skipped = [{ ref: MOVEMENT, reason: { key: 'not_ready', text: { bg: 'а', en: 'b' } } }];
    answer('POST /v1/books/proposals', { entries: [journalEntry()], skipped });
    const body = { entityId: ENTITY, source: 'vat_entry', vatPeriodId: MONTH_ID };
    expect((await send('POST', '/proposals', body)).statusCode).toBe(400);
    const res = await send('POST', '/proposals', body, { 'idempotency-key': KEY });
    contract.check('post', '/api/firm/v1/books/proposals', res);
    expect(res.json()).toMatchObject({ entries: [{ status: { label: 'Чернова' } }], skipped });
    expect(lastCall()?.call.timeoutMs).toBeGreaterThan(10_000);
  });

  it('reads the rules of a company and changes one by its key', async () => {
    ctx = await firmApp();
    answer('GET /v1/books/posting-rules', { items: [] });
    const list = await get(`/posting-rules?entityId=${ENTITY}`);
    contract.check('get', '/api/firm/v1/books/posting-rules', list);
    const body = { entityId: ENTITY, version: 0, enabled: false, accounts: {} };
    await send('PUT', '/posting-rules/vat_sale', body);
    expect(lastCall()?.call).toMatchObject({ path: '/v1/books/posting-rules/vat_sale', body });
    expect((await send('PUT', '/posting-rules/..%2Faccounts', body)).statusCode).toBe(404);
  });
});

describe('bank movements', () => {
  it('shows one with its matches and a label on the movement inside', async () => {
    ctx = await firmApp();
    answer(`GET /v1/books/bank-movements/${MOVEMENT}`, movementView());
    const res = await get(`/bank-movements/${MOVEMENT}`);
    contract.check('get', '/api/firm/v1/books/bank-movements/{id}', res);
    expect(res.json()).toMatchObject({
      movement: { status: { label: 'Необработено' } },
      left: '120.00',
    });
  });

  it('accepts with a version and a key, undoes and ignores with a version', async () => {
    ctx = await firmApp();
    const items = { items: [{ entryId: ENTRY_ID, lineNo: 1, amount: '120.00' }] };
    const url = `/bank-movements/${MOVEMENT}`;
    for (const command of ['matches', 'undo', 'transitions'])
      answer(`POST /v1/books${url}/${command}`, movementView());
    expect((await send('POST', `${url}/matches`, items, V2)).statusCode).toBe(400);
    const unsound = await send('POST', `${url}/undo`, { matchId: KEY }, NO_VERSION);
    expect(unsound.statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
    const res = await send('POST', `${url}/matches`, items, { ...V2, 'idempotency-key': KEY });
    contract.check('post', '/api/firm/v1/books/bank-movements/{id}/matches', res);
    expect(lastCall()?.call.headers).toMatchObject({ 'if-match': '"2"', 'idempotency-key': KEY });
    expect((await send('POST', `${url}/undo`, { matchId: KEY }, V2)).statusCode).toBe(200);
    expect((await send('POST', `${url}/transitions`, { to: 'ignored' }, V2)).statusCode).toBe(200);
  });

  it('has no route that takes movements as they are typed', async () => {
    ctx = await firmApp();
    const res = await send(
      'POST',
      '/bank-movements',
      { movements: [] },
      { 'idempotency-key': KEY },
    );
    expect(res.statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('months, years and reports', () => {
  it('shows a month as the books are, with a label on the month inside', async () => {
    ctx = await firmApp();
    answer(`GET /v1/books/months/${MONTH_ID}/view`, monthView());
    const res = await get(`/months/${MONTH_ID}/view`);
    contract.check('get', '/api/firm/v1/books/months/{id}/view', res);
    expect(res.json()).toMatchObject({ period: { status: { label: 'В работа' } } });
  });

  it('confirms points of a year but never edits a month', async () => {
    ctx = await firmApp();
    answer(`PATCH /v1/books/years/${MONTH_ID}`, bookMonth('2026'));
    const body = { confirmed: ['confirm_inventory'] };
    expect((await send('PATCH', `/years/${MONTH_ID}`, body, V2)).statusCode).toBe(200);
    expect((await send('PATCH', `/months/${MONTH_ID}`, body, V2)).statusCode).toBe(404);
  });

  it.each([
    [`/trial-balance?entityId=${ENTITY}&from=2026-01&to=2026-11`],
    [`/ledger?accountId=${CUSTOMERS}&from=2026-11`],
    [`/open-items?entityId=${ENTITY}&asOf=2026-11-30`],
    [`/year-figures?entityId=${ENTITY}&year=2026`],
    [`/assets/${ASSET}/plan`],
  ])('passes %s as a computation', async (url) => {
    ctx = await firmApp();
    expect((await get(url)).statusCode).toBe(200);
    expect(lastCall()?.call.path).toBe(`/v1/books${url}`);
    expect(lastCall()?.call.timeoutMs).toBeGreaterThan(10_000);
  });

  it('asks for a company and a sound period', async () => {
    ctx = await firmApp();
    expect((await get('/trial-balance')).statusCode).toBe(400);
    expect((await get(`/trial-balance?entityId=${ENTITY}&from=2026-13`)).statusCode).toBe(400);
    expect((await get(`/year-figures?entityId=${ENTITY}&year=26`)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});
