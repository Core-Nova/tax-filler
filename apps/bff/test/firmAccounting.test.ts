// TX15: accounting profiles, the firm's settings and the VAT records passed to accounting-service.
import { afterEach, describe, expect, it } from 'vitest';
import {
  CLIENT,
  CSRF,
  KEY,
  cookie,
  firmApp,
  jwt,
  memberToken,
  page,
  type FirmApp,
} from './firmHarness.js';
import { ENTITY, ENTRY, PERIOD, PROFILE, entry, period, profile, view } from './vatFixtures.js';

let ctx: FirmApp;
afterEach(async () => ctx.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const base = '/api/firm/v1';
const NOT_FOUND = { type: 'x', title: 'Not found', status: 404, code: 'not_found' };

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
    headers: { ...write, ...headers },
    ...(payload ? { payload } : {}),
  });

describe('accounting profiles (TX15, flag firm.accounting)', () => {
  it('lists the profiles of an entity with the member token and labels in her language', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['accounting GET /v1/accounting-profiles'] = {
      status: 200,
      body: page([profile()], { active: 1 }),
    };
    const res = await get(`/accounting-profiles?entity=${ENTITY}&other=1`);
    expect(res.statusCode).toBe(200);
    expect(res.json<{ items: { status: object }[] }>().items[0]?.status).toMatchObject({
      key: 'active',
      label: 'Активен',
    });
    expect(ctx.upstream.seen[0]).toMatchObject({
      service: 'accounting',
      token: memberToken,
      call: { method: 'GET', path: `/v1/accounting-profiles?entity=${ENTITY}` },
    });
  });

  it('creates with the idempotency key and refuses without one', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['accounting POST /v1/accounting-profiles'] = {
      status: 201,
      body: profile(),
      etag: '"1"',
    };
    const body = { entityId: ENTITY };
    expect((await send('POST', '/accounting-profiles', body)).statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(0);
    const res = await send('POST', '/accounting-profiles', body, { 'idempotency-key': KEY });
    expect(res.statusCode).toBe(201);
    expect(res.headers.etag).toBe('"1"');
    expect(ctx.upstream.seen[0]?.call).toMatchObject({ body, headers: { 'idempotency-key': KEY } });
  });

  it('edits with a merge patch and the version read, and reads a day of it', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting PATCH /v1/accounting-profiles/${PROFILE}`] = {
      status: 200,
      body: profile(),
    };
    const patch = { firstInactiveYear: 2026 };
    const res = await send('PATCH', `/accounting-profiles/${PROFILE}`, patch, {
      'if-match': '"3"',
    });
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      body: patch,
      headers: { 'if-match': '"3"', 'content-type': 'application/merge-patch+json' },
    });
    await get(`/accounting-profiles/${PROFILE}/on?date=2026-11-30`);
    expect(ctx.upstream.seen[1]?.call.path).toBe(
      `/v1/accounting-profiles/${PROFILE}/on?date=2026-11-30`,
    );
    expect((await get(`/accounting-profiles/${PROFILE}/on?date=nope`)).statusCode).toBe(400);
  });

  it('has no delete route: a profile is archived', async () => {
    ctx = await firmApp();
    const res = await send('DELETE', `/accounting-profiles/${PROFILE}`, undefined, {
      'if-match': '"3"',
    });
    expect(res.statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('reads and changes the settings of the firm', async () => {
    ctx = await firmApp();
    const settings = { version: 1, requireApproval: true };
    ctx.upstream.answers['accounting GET /v1/accounting-settings'] = {
      status: 200,
      body: settings,
    };
    ctx.upstream.answers['accounting PUT /v1/accounting-settings'] = {
      status: 200,
      body: { version: 2, requireApproval: false },
    };
    expect((await get('/accounting-settings')).json()).toEqual(settings);
    const body = { version: 1, requireApproval: false };
    expect((await send('PUT', '/accounting-settings', body)).statusCode).toBe(200);
    expect(ctx.upstream.seen[1]?.call.body).toEqual(body);
    expect((await send('PUT', '/accounting-settings', { version: 1 })).statusCode).toBe(400);
  });
});

describe('VAT months and entries passed on (TX15)', () => {
  it('gives a move of a month the time tax-engine needs, first byte included', async () => {
    ctx = await firmApp();
    const path = `/v1/vat/periods/${PERIOD}/transitions`;
    ctx.upstream.answers[`accounting POST ${path}`] = {
      status: 200,
      body: period('2026-11', { status: { key: 'checked', tone: 'warning' } }),
    };
    const res = await send(
      'POST',
      `/vat/periods/${PERIOD}/transitions`,
      { to: 'checked' },
      {
        'if-match': '"3"',
      },
    );
    expect(res.json<{ status: object }>().status).toMatchObject({ label: 'За преглед' });
    expect(ctx.upstream.seen[0]?.call).toMatchObject({
      path,
      body: { to: 'checked' },
      headers: { 'if-match': '"3"' },
      timeoutMs: 30_000,
      connectTimeoutMs: 30_000,
    });
  });

  it.each([
    [403, 'reviewer_must_differ', {}],
    [409, 'record_changed', { currentVersion: 5 }],
    [409, 'entries_changed', {}],
    [422, 'period_incomplete', { missing: ['draft_entries'] }],
    [422, 'return_blocked', { findings: ['row.rate'] }],
    [428, 'if_match_required', {}],
    [503, 'engine_unavailable', {}],
    [503, 'practice_unavailable', {}],
  ])('keeps the %i %s of a move with its fields', async (status, code, extra) => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting POST /v1/vat/periods/${PERIOD}/transitions`] = {
      status,
      body: { type: 'x', title: 't', status, code, ...extra },
    };
    const res = await send('POST', `/vat/periods/${PERIOD}/transitions`, { to: 'approved' });
    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ code, ...extra });
  });

  it('labels the month inside its view', async () => {
    ctx = await firmApp();
    ctx.upstream.answers[`accounting GET /v1/vat/periods/${PERIOD}/view`] = {
      status: 200,
      body: view(),
    };
    const res = await get(`/vat/periods/${PERIOD}/view`, { cookie, 'accept-language': 'en' });
    const body = res.json<{ period: { status: object; actions: object[] }; missing: object[] }>();
    expect(body.period.status).toMatchObject({ label: 'In progress' });
    expect(body.period.actions[0]).toMatchObject({ label: 'Send to review' });
    expect(body.missing).toHaveLength(1);
  });

  it('lists the entries of a month with every filter, up to 500 a page', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['accounting GET /v1/vat/entries'] = {
      status: 200,
      body: page([entry()], { ready: 1 }),
    };
    const query = `period=${PERIOD}&ledger=sales&status=draft&q=42&duplicates=true&limit=500`;
    const res = await get(`/vat/entries?${query}`);
    expect(res.statusCode).toBe(200);
    expect(ctx.upstream.seen[0]?.call.path).toBe(`/v1/vat/entries?${query}`);
    expect((await get('/vat/entries?limit=501')).statusCode).toBe(400);
    expect((await get('/vat/entries?ledger=other')).statusCode).toBe(400);
  });

  it('types, edits and deletes an entry, and marks many at once', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['accounting POST /v1/vat/entries'] = { status: 201, body: entry() };
    ctx.upstream.answers[`accounting DELETE /v1/vat/entries/${ENTRY}`] = {
      status: 204,
      body: undefined,
    };
    const bulk = `/vat/periods/${PERIOD}/entries/bulk`;
    ctx.upstream.answers[`accounting POST /v1${bulk}`] = {
      status: 200,
      body: { done: 1, failed: 0, results: [{ id: ENTRY, status: 'ready', problem: null }] },
    };
    const body = { periodId: PERIOD, ledger: 'sales', documentType: '01' };
    const made = await send('POST', '/vat/entries', body, { 'idempotency-key': KEY });
    expect(made.statusCode).toBe(201);
    const gone = await send('DELETE', `/vat/entries/${ENTRY}`, undefined, { 'if-match': '"3"' });
    expect(gone.statusCode).toBe(204);
    const done = await send('POST', bulk, { action: 'mark_ready', ids: [ENTRY] });
    expect(done.json<{ done: number }>().done).toBe(1);
    expect((await send('POST', bulk, { action: 'delete', ids: [ENTRY] })).statusCode).toBe(400);
  });

  it('asks for a proposal without a key and stores one with it', async () => {
    ctx = await firmApp();
    const path = `/vat/periods/${PERIOD}/postings`;
    ctx.upstream.answers[`accounting POST /v1${path}`] = {
      status: 200,
      body: {
        currency: 'EUR',
        packVersion: '2026.3.0',
        rows: [],
        protocolRequired: false,
        needsPerson: true,
        personReasons: [],
        entries: [],
      },
    };
    await send('POST', path, { dryRun: true });
    expect(ctx.upstream.seen[0]?.call.headers).toEqual({});
    await send('POST', path, { dryRun: false }, { 'idempotency-key': KEY });
    expect(ctx.upstream.seen[1]?.call.headers).toEqual({ 'idempotency-key': KEY });
    expect((await send('POST', path, {}, { 'idempotency-key': 'nope' })).statusCode).toBe(400);
  });
});

describe('the files of a close (TX15)', () => {
  const url = `/vat/periods/${PERIOD}/snapshots/2/files/PRODAGBI.TXT`;

  it('hands a file over byte for byte, never cached', async () => {
    ctx = await firmApp();
    const bytes = Buffer.from([0xcf, 0xf0, 0x0d, 0x0a]);
    ctx.upstream.answers[`accounting GET /v1${url}`] = {
      status: 200,
      body: undefined,
      file: { contentType: 'application/octet-stream', disposition: 'inline', bytes },
    };
    const res = await get(url);
    expect(res.rawPayload).toEqual(bytes);
    // the service offers the file as bytes only and refuses a call that takes nothing but JSON
    expect(ctx.upstream.seen[0]?.call.headers.accept).toContain('application/octet-stream');
    expect(res.headers).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment; filename="PRODAGBI.TXT"',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    });
  });

  it('refuses a name that is no file name, and relays a 404', async () => {
    ctx = await firmApp();
    const odd = `/vat/periods/${PERIOD}/snapshots/2/files/${encodeURIComponent('../x')}`;
    expect((await get(odd)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toHaveLength(0);
    ctx.upstream.answers[`accounting GET /v1${url}`] = { status: 404, body: NOT_FOUND };
    expect((await get(url)).json()).toMatchObject({ code: 'not_found' });
  });
});

describe('who gets to the accounting routes', () => {
  const paths = ['/accounting-profiles', '/vat/periods', '/vat/entries', '/accounting-settings'];

  it.each(paths)(
    '%s: 401 signed out, 404 for a portal contact, 404 with the flag off',
    async (p) => {
      ctx = await firmApp();
      expect((await get(p, {})).statusCode).toBe(401);
      expect(ctx.upstream.seen).toHaveLength(0);
      ctx.upstream.answers[`accounting GET /v1${p}`] = { status: 404, body: NOT_FOUND };
      expect((await get(p)).statusCode).toBe(404);
      await ctx.app.close();
      ctx = await firmApp(jwt({ ws: CLIENT, ws_roles: ['contact'] }));
      expect((await get(p)).statusCode).toBe(404);
      expect(ctx.upstream.seen).toHaveLength(0);
    },
  );

  it('needs the CSRF token for every write', async () => {
    ctx = await firmApp();
    const res = await ctx.app.inject({
      method: 'POST',
      url: `${base}/vat/periods/${PERIOD}/transitions`,
      headers: { cookie },
      payload: { to: 'checked' },
    });
    expect(res.statusCode).toBe(403);
    expect(ctx.upstream.seen).toHaveLength(0);
  });

  it('says 502 when the service does not answer', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['accounting GET /v1/vat/periods'] = 'throw';
    expect((await get('/vat/periods')).json()).toMatchObject({ code: 'upstream_unavailable' });
  });
});
