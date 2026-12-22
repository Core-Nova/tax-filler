import { afterEach, describe, expect, it } from 'vitest';
import { CSRF, CLIENT, JOB, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => {
  await ctx.app.close();
});

const write = { cookie, 'x-csrf-token': CSRF };
const base = '/api/firm/v1/bookkeeping';
const scope = `client=${CLIENT}`;
const NOT_FOUND = { type: 'x', title: 'Not found', status: 404, code: 'not_found' };

const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const csv = (url: string, payload: string | Buffer, type = 'text/csv; charset=utf-8') =>
  ctx.app.inject({ method: 'POST', url, headers: { ...write, 'content-type': type }, payload });

const putMapping = (payload: object, headers: Record<string, string> = {}) =>
  ctx.app.inject({
    method: 'PUT',
    url: `${base}/account-mapping?${scope}`,
    headers: { ...write, ...headers },
    payload,
  });

const mapping = {
  clientId: CLIENT,
  entityId: null,
  version: 3,
  rows: [{ sourceAccount: '411', targetAccount: '702', label: null }],
  updatedAt: '2026-12-01T10:00:00Z',
};
const preview = {
  id: JOB,
  clientId: CLIENT,
  entityId: null,
  status: 'preview',
  layout: 'taxfiller.journal.v1',
  sha256: 'a'.repeat(64),
  size: 120,
  lineCount: 2,
  accountCount: 2,
  totals: [{ currency: 'BGN', amount: '2481.25' }],
  dateFrom: '2026-01-02',
  dateTo: '2026-01-31',
  unmappedAccounts: ['411'],
  mappingVersion: 3,
  createdAt: '2026-12-01T10:00:00Z',
  expiresAt: '2026-12-08T10:00:00Z',
  confirmedAt: null,
};

describe('account mapping (AF41, flag firm.journal_import)', () => {
  it('reads the mapping with the member token and passes the ETag on', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document GET /v1/bookkeeping/account-mapping'] = {
      status: 200,
      body: mapping,
      etag: '"3"',
    };
    const res = await get(`${base}/account-mapping?${scope}&other=1`);
    expect(res.statusCode).toBe(200);
    expect(res.headers.etag).toBe('"3"');
    expect(res.json<{ rows: unknown[] }>().rows).toHaveLength(1);
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'document',
      token: memberToken,
      call: { method: 'GET', path: `/v1/bookkeeping/account-mapping?client=${CLIENT}` },
    });
  });

  it('needs a client id and relays the 404 of a flag that is off', async () => {
    ctx = await firmApp();
    expect((await get(`${base}/account-mapping`)).statusCode).toBe(400);
    expect((await get(`${base}/account-mapping?client=nope`)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
    ctx.upstream.answers['document GET /v1/bookkeeping/account-mapping'] = {
      status: 404,
      body: NOT_FOUND,
    };
    const res = await get(`${base}/account-mapping?${scope}`);
    expect(res.statusCode).toBe(404);
    expect(res.json<{ code: string }>().code).toBe('not_found');
  });

  it('saves the rows with the version the member read', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document PUT /v1/bookkeeping/account-mapping'] = {
      status: 200,
      body: mapping,
      etag: '"4"',
    };
    const body = { rows: [{ sourceAccount: '411', targetAccount: '702' }] };
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `${base}/account-mapping?${scope}&entity=${JOB}`,
      headers: { ...write, 'if-match': '"3"' },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers.etag).toBe('"4"');
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      method: 'PUT',
      path: `/v1/bookkeeping/account-mapping?client=${CLIENT}&entity=${JOB}`,
      body,
      headers: { 'if-match': '"3"' },
    });
  });

  it('sends a first mapping without If-Match', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `${base}/account-mapping?${scope}`,
      headers: write,
      payload: { rows: [] },
    });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.headers).toEqual({});
  });

  it('refuses a bad body or version before any call', async () => {
    ctx = await firmApp();
    expect(
      (await putMapping({ rows: [{ sourceAccount: '41 1', targetAccount: '702' }] })).statusCode,
    ).toBe(400);
    expect(
      (await putMapping({ rows: [{ sourceAccount: '411', targetAccount: '702', x: 1 }] }))
        .statusCode,
    ).toBe(400);
    expect((await putMapping({ rows: [], extra: 1 })).statusCode).toBe(400);
    expect((await putMapping({ rows: [] }, { 'if-match': 'abc' })).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it.each([
    [409, 'record_changed', { currentVersion: 5 }],
    [428, 'if_match_required', {}],
    [400, 'duplicate_source_account', {}],
  ])('keeps the %i %s of the service with its fields', async (status, code, extra) => {
    ctx = await firmApp();
    ctx.upstream.answers['document PUT /v1/bookkeeping/account-mapping'] = {
      status,
      body: { type: 'x', title: 't', status, code, ...extra },
    };
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `${base}/account-mapping?${scope}`,
      headers: write,
      payload: { rows: [] },
    });
    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ code, ...extra });
  });

  it('needs the CSRF token to save', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'PUT',
      url: `${base}/account-mapping?${scope}`,
      headers: { cookie },
      payload: { rows: [] },
    });
    expect(res.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('journal import preview (AF41)', () => {
  const url = `${base}/journal-imports?${scope}`;
  const file = 'entry_date,document_number,debit_account,credit_account,amount,currency\n';

  it('passes the file as bytes, as text/csv, with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/bookkeeping/journal-imports'] = {
      status: 201,
      body: preview,
    };
    const res = await csv(url, `${file}2026-01-02,INV-1,411,702,1200.50,BGN\n`);
    expect(res.statusCode).toBe(201);
    expect(res.json<{ totals: Array<{ amount: string }> }>().totals[0]?.amount).toBe('2481.25');
    const seen = ctx.upstream.seen[0];
    expect(seen?.token).toBe(memberToken);
    expect(seen?.call.path).toBe(`/v1/bookkeeping/journal-imports?client=${CLIENT}`);
    expect(seen?.call.headers['content-type']).toBe('text/csv');
    expect(seen?.call.raw?.toString()).toBe(`${file}2026-01-02,INV-1,411,702,1200.50,BGN\n`);
    expect(seen?.call.body).toBeUndefined();
  });

  it('keeps the bytes of a file with a byte order mark', async () => {
    ctx = await firmApp();
    const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(file)]);
    await csv(url, bytes);
    expect([...(ctx.upstream.seen[0]?.call.raw ?? [])].slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('refuses another content type with 415 before any call', async () => {
    ctx = await firmApp();
    const json = await ctx.app.inject({
      method: 'POST',
      url,
      headers: write,
      payload: { a: 1 },
    });
    expect(json.statusCode).toBe(415);
    expect(json.json<{ code: string }>().code).toBe('unsupported_content_type');
    const pdf = await csv(url, 'x', 'application/pdf');
    expect(pdf.statusCode).toBe(415);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('refuses a body past 5 MiB with 413 before any call', async () => {
    ctx = await firmApp();
    const res = await csv(url, Buffer.alloc(5 * 1024 * 1024 + 1, 0x61));
    expect(res.statusCode).toBe(413);
    expect(res.json<{ code: string }>().code).toBe('file_too_large');
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('takes a file of exactly 5 MiB', async () => {
    ctx = await firmApp();
    const res = await csv(url, Buffer.alloc(5 * 1024 * 1024, 0x61));
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.raw?.length).toBe(5 * 1024 * 1024);
  });

  it('needs a client id', async () => {
    ctx = await firmApp();
    expect((await csv(`${base}/journal-imports`, file)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
  });
});

describe('journal import preview refusals (AF41)', () => {
  const url = `${base}/journal-imports?${scope}`;
  const file = 'entry_date,document_number,debit_account,credit_account,amount,currency\n';

  it.each([
    [404, 'not_found', {}],
    [409, 'already_imported', {}],
    [415, 'unsupported_content_type', {}],
    [413, 'file_too_large', {}],
    [422, 'journal_invalid', { issues: [{ row: 3, column: 'amount', code: 'invalid_amount' }] }],
  ])('keeps the %i %s of the service', async (status, code, extra) => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/bookkeeping/journal-imports'] = {
      status,
      body: { type: 'x', title: 't', status, code, ...extra },
    };
    const res = await csv(url, file);
    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ code, ...extra });
  });

  it('never logs the file', async () => {
    ctx = await firmApp();
    const res = await csv(url, `${file}2026-01-02,SECRET-DOC,411,702,1.00,BGN\n`);
    expect(res.payload).not.toContain('SECRET-DOC');
  });
});

describe('journal imports: list, read, lines, confirm, delete (AF41)', () => {
  const one = `${base}/journal-imports/${JOB}`;

  it('lists the imports of a client with the paging passed on', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document GET /v1/bookkeeping/journal-imports'] = {
      status: 200,
      body: { items: [preview], nextCursor: 'c2' },
    };
    const res = await get(`${base}/journal-imports?${scope}&limit=20&cursor=c1&x=1`);
    expect(res.statusCode).toBe(200);
    expect(res.json<{ nextCursor: string | null }>().nextCursor).toBe('c2');
    expect(ctx.upstream.seen[0]?.call.path).toBe(
      `/v1/bookkeeping/journal-imports?client=${CLIENT}&cursor=c1&limit=20`,
    );
    expect((await get(`${base}/journal-imports?${scope}&limit=101`)).statusCode).toBe(400);
  });

  it('reads one import, and an unknown id is 404 without a call', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/bookkeeping/journal-imports/${JOB}`] = {
      status: 200,
      body: preview,
    };
    expect((await get(one)).json<{ status: string }>().status).toBe('preview');
    expect((await get(`${base}/journal-imports/nope`)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(1);
  });

  it('relays the 404 of an expired preview or a flag that is off', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/bookkeeping/journal-imports/${JOB}`] = {
      status: 404,
      body: NOT_FOUND,
    };
    expect((await get(one)).statusCode).toBe(404);
  });

  it('reads the lines with the paging, decimals as the service sent them', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/bookkeeping/journal-imports/${JOB}/lines`] = {
      status: 200,
      body: {
        items: [
          {
            line: 1,
            row: 2,
            entryDate: '2026-01-02',
            documentNumber: 'INV-1',
            debitAccount: '411',
            creditAccount: '702',
            debitTarget: null,
            creditTarget: null,
            amount: '1200.50',
            currency: 'BGN',
            counterpartyEik: null,
            description: null,
          },
        ],
        nextCursor: null,
      },
    };
    const res = await get(`${one}/lines?limit=500&cursor=c1`);
    expect(res.statusCode).toBe(200);
    expect(res.json<{ items: Array<{ amount: string }> }>().items[0]?.amount).toBe('1200.50');
    expect(ctx.upstream.seen[0]?.call.path).toBe(
      `/v1/bookkeeping/journal-imports/${JOB}/lines?cursor=c1&limit=500`,
    );
    expect((await get(`${one}/lines?limit=501`)).statusCode).toBe(400);
    expect((await get(`${one}/lines?limit=0`)).statusCode).toBe(400);
  });
});

describe('journal import confirm and delete (AF41)', () => {
  const one = `${base}/journal-imports/${JOB}`;

  it('confirms with the member token', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document POST /v1/bookkeeping/journal-imports/${JOB}/confirm`] = {
      status: 200,
      body: { ...preview, status: 'confirmed', confirmedAt: '2026-12-02T10:00:00Z' },
    };
    const res = await ctx.app.inject({ method: 'POST', url: `${one}/confirm`, headers: write });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ status: string }>().status).toBe('confirmed');
    expect(ctx.upstream.seen[0]).toMatchObject({ token: memberToken, call: { method: 'POST' } });
  });

  it.each([
    ['mapping_changed', { mappingVersion: 4 }],
    ['mapping_incomplete', { unmappedAccounts: ['411', '501'] }],
    ['already_confirmed', {}],
    ['already_imported', {}],
  ])('keeps the 409 %s of a refused confirm with its fields', async (code, extra) => {
    ctx = await firmApp();
    ctx.upstream.answers[`document POST /v1/bookkeeping/journal-imports/${JOB}/confirm`] = {
      status: 409,
      body: { type: 'x', title: 't', status: 409, code, ...extra },
    };
    const res = await ctx.app.inject({ method: 'POST', url: `${one}/confirm`, headers: write });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code, ...extra });
  });

  it('deletes a preview (204) and keeps the 409 import_confirmed', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document DELETE /v1/bookkeeping/journal-imports/${JOB}`] = {
      status: 204,
      body: undefined,
    };
    const res = await ctx.app.inject({ method: 'DELETE', url: one, headers: write });
    expect(res.statusCode).toBe(204);
    ctx.upstream.answers[`document DELETE /v1/bookkeeping/journal-imports/${JOB}`] = {
      status: 409,
      body: { type: 'x', title: 't', status: 409, code: 'import_confirmed' },
    };
    const again = await ctx.app.inject({ method: 'DELETE', url: one, headers: write });
    expect(again.statusCode).toBe(409);
    expect(again.json<{ code: string }>().code).toBe('import_confirmed');
  });

  it('needs the CSRF token to confirm and to delete', async () => {
    ctx = await firmApp();
    for (const [method, url] of [
      ['POST', `${one}/confirm`],
      ['DELETE', one],
    ] as const) {
      const res = await ctx.app.inject({ method, url, headers: { cookie } });
      expect(res.statusCode).toBe(403);
    }
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('answers 502 when document-service cannot be reached', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`document GET /v1/bookkeeping/journal-imports/${JOB}`] = 'throw';
    expect((await get(one)).statusCode).toBe(502);
  });
});
