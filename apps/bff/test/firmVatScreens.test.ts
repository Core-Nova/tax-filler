// TX17: the composed VAT reads of the firm API: an entity's months, the firm's month and the preview of an import.
import { afterEach, describe, expect, it } from 'vitest';
import type { RecordCall } from '../src/clients/records.js';
import type { VatImportPreview } from '../src/services/vatImportPreview.js';
import type { VatFirmMonth, VatMonthItem } from '../src/services/vatMonths.js';
import { OpenApiContract } from './contract/openapi.js';
import { CLIENT, CSRF, cookie, firmApp, page, type FirmApp } from './firmHarness.js';
import {
  ENTITY,
  ENTITY_2,
  PERIOD,
  VAT_NUMBER,
  deadlines,
  entry,
  period,
  profile,
  readFiles,
  view,
} from './vatFixtures.js';

const contract = new OpenApiContract('bff-firm.yaml');
const base = '/api/firm/v1/vat';
const DEADLINES = 'taxengine GET /v1/BG/2026/deadlines';
const READ = 'taxengine POST /v1/BG/2026/vat/files/read';

let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const get = (url: string) =>
  ctx.app.inject({ method: 'GET', url: `${base}${url}`, headers: { cookie } });
const callsOf = (path: string): RecordCall[] =>
  ctx.upstream.seen.map((s) => s.call).filter((c) => c.path.startsWith(path));

/** Answers a cursor list page by page: the page is the number in the cursor. */
function pagesOf(path: string, pages: unknown[][]) {
  const before = ctx.upstream.call.bind(ctx.upstream);
  ctx.upstream.call = async (service, token, call) => {
    if (call.path.split('?')[0] !== path) return before(service, token, call);
    const at = Number(new URLSearchParams(call.path.split('?')[1]).get('cursor') ?? '0');
    ctx.upstream.answers[`${service} GET ${path}`] = {
      status: 200,
      body: { items: pages[at] ?? [], nextCursor: at + 1 < pages.length ? String(at + 1) : null },
    };
    return before(service, token, call);
  };
}

describe('the months of one entity', () => {
  it('says state, due date, result and what blocks each month', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['accounting GET /v1/vat/periods'] = {
      status: 200,
      body: page([period()]),
    };
    ctx.upstream.answers[`accounting GET /v1/vat/periods/${PERIOD}/view`] = {
      status: 200,
      body: view(),
    };
    ctx.upstream.answers[DEADLINES] = {
      status: 200,
      body: deadlines('2026-11', '2026-12-13', '2026-12-14'),
    };
    const res = await get(`/months?entity=${ENTITY}`);
    contract.check('get', '/api/firm/v1/vat/months', res);
    const item = res.json<{ items: VatMonthItem[] }>().items[0];
    expect(item).toMatchObject({
      id: PERIOD,
      period: '2026-11',
      status: { key: 'open', label: 'В работа' },
      due: { date: '2026-12-14', statutory: '2026-12-13', verify: false },
      result: { blockingFindings: 1, warnings: 1, currency: 'EUR' },
    });
    expect(item?.result?.outcome?.payable).toBe('20.00');
    expect(item?.result?.missing[0]?.code).toBe('draft_entries');
    expect(callsOf('/v1/vat/periods?')[0]?.path).toBe(`/v1/vat/periods?entity=${ENTITY}&limit=12`);
  });

  it('keeps the month when its view or the rules do not answer, and never guesses a date', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['accounting GET /v1/vat/periods'] = {
      status: 200,
      body: page([period()]),
    };
    ctx.upstream.answers[`accounting GET /v1/vat/periods/${PERIOD}/view`] = 'throw';
    ctx.upstream.answers[DEADLINES] = 'throw';
    const res = await get(`/months?entity=${ENTITY}`);
    contract.check('get', '/api/firm/v1/vat/months', res);
    expect(res.json<{ items: VatMonthItem[] }>().items[0]).toMatchObject({
      due: null,
      result: null,
    });
  });

  it('needs an entity and at most a year at once; a refusal of the list is the answer', async () => {
    ctx = await firmApp();
    expect((await get('/months')).statusCode).toBe(400);
    expect((await get(`/months?entity=${ENTITY}&limit=13`)).statusCode).toBe(400);
    ctx.upstream.answers['accounting GET /v1/vat/periods'] = {
      status: 403,
      body: { type: 'x', title: 't', status: 403, code: 'permission_missing' },
    };
    const res = await get(`/months?entity=${ENTITY}`);
    expect(res.json()).toMatchObject({ status: 403, code: 'permission_missing' });
  });
});

const registered = (from: string, to: string | null) =>
  profile(ENTITY_2, [{ vatNumber: 'BG000000001', ground: 'mandatory', from, to }]);

describe('one month across the firm', () => {
  it('lists the opened months and the registered entities nobody has opened', async () => {
    ctx = await firmApp();
    pagesOf('/v1/vat/periods', [[period('2026-12'), period('2026-11')], [period('2026-10')]]);
    pagesOf('/v1/accounting-profiles', [[profile()], [registered('2026-11-20', null)]]);
    ctx.upstream.answers['practice GET /v1/entities'] = 'throw';
    ctx.upstream.answers[DEADLINES] = { status: 200, body: deadlines('2026-11', '2026-12-14') };
    const res = await get('/months/2026-11');
    contract.check('get', '/api/firm/v1/vat/months/{period}', res);
    const month = res.json<VatFirmMonth>();
    expect(month).toMatchObject({ period: '2026-11', truncated: false });
    expect(month.due?.date).toBe('2026-12-14');
    expect(month.items).toMatchObject([
      { entityId: ENTITY, clientId: CLIENT, vatNumber: VAT_NUMBER, periodId: PERIOD },
      { entityId: ENTITY_2, vatNumber: 'BG000000001', periodId: null, status: null },
    ]);
  });

  it('reads no further than the first older month and never a view per client', async () => {
    ctx = await firmApp();
    pagesOf('/v1/vat/periods', [[period('2026-11'), period('2026-10')], [period('2026-09')]]);
    pagesOf('/v1/accounting-profiles', [[profile()]]);
    await get('/months/2026-11');
    expect(callsOf('/v1/vat/periods?')).toHaveLength(1);
    expect(ctx.upstream.seen.some((s) => s.call.path.endsWith('/view'))).toBe(false);
  });

  it('leaves out an entity whose registration ended before the month', async () => {
    ctx = await firmApp();
    pagesOf('/v1/vat/periods', [[]]);
    pagesOf('/v1/accounting-profiles', [[registered('2020-01-01', '2026-10-31')]]);
    expect((await get('/months/2026-11')).json<VatFirmMonth>().items).toEqual([]);
  });

  it('says so when there is more than it reads', async () => {
    ctx = await firmApp();
    const many = Array.from({ length: 12 }, () => [period('2026-11')]);
    pagesOf('/v1/vat/periods', many);
    pagesOf('/v1/accounting-profiles', [[]]);
    const month = (await get('/months/2026-11')).json<VatFirmMonth>();
    expect(month.truncated).toBe(true);
    expect(callsOf('/v1/vat/periods?')).toHaveLength(10);
  });

  it('is 404 for a month that is none, without a call', async () => {
    ctx = await firmApp();
    expect((await get('/months/2026-13')).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

const PREVIEW = `${base}/periods/${PERIOD}/imports/preview`;
const files = [{ name: 'PRODAGBI.TXT', contentBase64: 'AAAA' }];
const send = (payload: unknown = { files }, to = PREVIEW) =>
  ctx.app.inject({
    method: 'POST',
    url: to,
    headers: { cookie, 'x-csrf-token': CSRF },
    payload: payload as object,
  });

async function month(read = readFiles(), entries: unknown[] = [entry()]) {
  ctx = await firmApp();
  ctx.upstream.answers[`accounting GET /v1/vat/periods/${PERIOD}`] = {
    status: 200,
    body: period(),
  };
  ctx.upstream.answers['accounting GET /v1/accounting-profiles'] = {
    status: 200,
    body: page([profile()]),
  };
  ctx.upstream.answers['accounting GET /v1/vat/entries'] = { status: 200, body: page(entries) };
  ctx.upstream.answers[READ] = { status: 200, body: read };
}

describe('the preview of an import', () => {
  it('shows the sums before and after, and the rows that are there already', async () => {
    await month();
    const res = await send();
    contract.check('post', '/api/firm/v1/vat/periods/{id}/imports/preview', res);
    const preview = res.json<VatImportPreview>();
    expect(preview.refusals).toEqual([]);
    expect(preview.sales).toMatchObject({
      rowsInFile: 2,
      alreadyThere: 1,
      now: { ready: 1, totals: { '11': '100.00', '12': '20.00' } },
      after: { ready: 2, totals: { '11': '110.05', '12': '22.01' } },
    });
    expect(preview.sales.rows.map((r) => [r.number, r.alreadyThere])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(preview.purchases.after).toEqual({ ready: 1, totals: { '10': '7.50' } });
    expect(preview.findings[0]).toMatchObject({ severity: 'warning', ledger: 'sales' });
    expect(preview.comparedAll).toBe(true);
  });

  it('never passes on the name of the person who filed', async () => {
    await month();
    const res = await send();
    expect(res.payload).not.toContain('Sample Person');
  });

  it('counts a document that is twice in the file, and not one that was left out', async () => {
    const twice = readFiles();
    const row = twice.sales[1];
    if (row) twice.sales = [row, { ...row, number: 3 }];
    await month(twice, [entry({}, 'excluded')]);
    const preview = (await send()).json<VatImportPreview>();
    expect(preview.sales.alreadyThere).toBe(2);
    expect(preview.sales.now).toEqual({ ready: 0, totals: {} });
  });

  it('compares with every month of the entity, and sums only this one', async () => {
    await month(readFiles(), [entry({ periodId: CLIENT })]);
    const preview = (await send()).json<VatImportPreview>();
    expect(preview.sales).toMatchObject({ alreadyThere: 1, now: { ready: 0 } });
    expect(callsOf('/v1/vat/entries')[0]?.path).toBe(`/v1/vat/entries?entity=${ENTITY}&limit=500`);
  });

  it.each([
    ['other_period', { period: '2026-10' }],
    ['other_vat_number', { vatNumber: 'BG999999999' }],
  ])('says the import would be refused: %s', async (code, over) => {
    await month(readFiles(over));
    expect((await send()).json<VatImportPreview>().refusals).toEqual([code]);
  });

  it('relays an unreadable package and a month the member may not see', async () => {
    await month();
    ctx.upstream.answers[READ] = {
      status: 400,
      body: { type: 'x', title: 't', status: 400, code: 'vat_file_unknown' },
    };
    expect((await send()).json()).toMatchObject({ status: 400, code: 'vat_file_unknown' });
    ctx.upstream.answers[`accounting GET /v1/vat/periods/${PERIOD}`] = {
      status: 404,
      body: { type: 'x', title: 't', status: 404, code: 'not_found' },
    };
    const seen = callsOf('/v1/BG/2026/vat').length;
    expect((await send()).statusCode).toBe(404);
    expect(callsOf('/v1/BG/2026/vat')).toHaveLength(seen);
  });

  it('refuses a wrong body, too many files and more than 12 MiB before any call', async () => {
    await month();
    expect((await send({ files: [] })).statusCode).toBe(400);
    expect((await send({ files: Array(5).fill(files[0]) })).statusCode).toBe(400);
    expect((await send({ files: [{ name: 'A.TXT', contentBase64: 'не' }] })).statusCode).toBe(400);
    const big = { files: [{ name: 'A.TXT', contentBase64: 'A'.repeat(12 * 1024 * 1024) }] };
    const res = await send(big);
    expect(res.json()).toMatchObject({ status: 413, code: 'file_too_large' });
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('counts previews and imports of a member together: 30 in 10 minutes', async () => {
    await month();
    const imports = `${base}/periods/${PERIOD}/imports`;
    ctx.upstream.answers[`accounting POST /v1/vat/periods/${PERIOD}/imports`] = {
      status: 409,
      body: { type: 'x', title: 't', status: 409, code: 'duplicate' },
    };
    for (let i = 0; i < 29; i += 1) await send();
    expect((await send({ files }, imports)).statusCode).toBe(409);
    const res = await send();
    expect(res.json()).toMatchObject({ status: 429, code: 'rate_limited' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('the last day of one month', () => {
  it('comes from the rules, and is null when they do not answer', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[DEADLINES] = {
      status: 200,
      body: deadlines('2026-11', '2026-12-13', '2026-12-14'),
    };
    const res = await get('/due/2026-11');
    contract.check('get', '/api/firm/v1/vat/due/{period}', res);
    expect(res.json()).toMatchObject({ period: '2026-11', due: { date: '2026-12-14' } });
    ctx.upstream.answers[DEADLINES] = 'throw';
    expect((await get('/due/2026-11')).json()).toEqual({ period: '2026-11', due: null });
    expect((await get('/due/2026-1')).statusCode).toBe(404);
  });
});

describe('the layout of a year', () => {
  it('passes the rule pack on, and its 404 for a year without VAT rules', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['taxengine GET /v1/BG/2024/vat/layout'] = {
      status: 404,
      body: { type: 'x', title: 't', status: 404, code: 'vat_not_defined' },
    };
    expect((await get('/layout?year=2024')).json()).toMatchObject({ code: 'vat_not_defined' });
    expect((await get('/layout')).statusCode).toBe(400);
  });
});
