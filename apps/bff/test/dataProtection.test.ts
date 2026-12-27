import { afterEach, describe, expect, it } from 'vitest';
import { EXPORT_PARTS } from '../src/services/clientExport.js';
import { CLIENT, CSRF, JOB, cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const write = { cookie, 'x-csrf-token': CSRF };
const get = (url: string) => ctx.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (url: string, payload?: object) =>
  ctx.app.inject({ method: 'POST', url, headers: write, ...(payload ? { payload } : {}) });

const EXPORT = '4f5a6b7c-8d9e-4f0a-9b1c-2d3e4f5a6b7c';
const record = (id: string, status: string, data: object = {}) => ({
  id,
  version: 1,
  status: { key: status, tone: 'info' },
  data,
});
const page = (...items: object[]) => ({ status: 200, body: { items, nextCursor: null } });

/** A payment has no envelope: its fields stand in the record itself. */
const PAYMENT = {
  id: JOB,
  invoiceId: EXPORT,
  clientId: CLIENT,
  amount: { amount: '120.00', currency: 'EUR' },
  paidOn: '2026-03-02',
  method: 'bank_transfer',
  source: 'manual',
};

const listAnswer = (service: string, type: string) => {
  // the records of accounting-service have fields of their own; an empty list is enough to see that it is asked for
  if (service === 'accounting') return page();
  return page(type === 'payments' ? PAYMENT : record(JOB, 'active'));
};

/** Every list of every part answers (one record, or none for accounting); the export opens and builds. */
function happyExport() {
  ctx.upstream.answers['document POST /v1/client-exports'] = {
    status: 201,
    body: { id: EXPORT, status: 'collecting' },
  };
  ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = {
    status: 200,
    body: record(CLIENT, 'client'),
  };
  for (const part of Object.values(EXPORT_PARTS)) {
    for (const type of part.types) {
      ctx.upstream.answers[`${part.service} GET /v1/${type}`] = listAnswer(part.service, type);
    }
  }
  for (const name of Object.keys(EXPORT_PARTS)) {
    ctx.upstream.answers[`document PUT /v1/client-exports/${EXPORT}/parts/${name}`] = {
      status: 204,
      body: undefined,
    };
  }
  ctx.upstream.answers[`document POST /v1/client-exports/${EXPORT}/build`] = {
    status: 202,
    body: { id: EXPORT, status: 'building' },
  };
}

describe('client export (AF28)', () => {
  it('collects every part with the caller token, only by client, and builds', async () => {
    ctx = await firmApp();
    happyExport();
    const res = await post(`/api/firm/v1/clients/${CLIENT}/exports`, { purpose: 'handover' });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ id: EXPORT, status: 'building' });
    expect(ctx.upstream.seen.every((s) => s.token === memberToken)).toBe(true);
    expect(ctx.upstream.seen[0]?.call.body).toEqual({ clientId: CLIENT, purpose: 'handover' });
    const lists = ctx.upstream.seen.filter(
      (s) => s.call.method === 'GET' && !s.call.path.startsWith('/v1/clients/'),
    );
    expect(lists.length).toBe(Object.values(EXPORT_PARTS).flatMap((p) => p.types).length);
    expect(lists.every((s) => s.call.path.includes(`client=${CLIENT}`))).toBe(true);
    const parts = ctx.upstream.seen.filter((s) => s.call.method === 'PUT');
    expect(parts.map((s) => s.call.path.split('/').at(-1))).toEqual([
      'practice',
      'work',
      'billing',
      'conversation',
      'vat',
      'payroll',
      'books',
      'corporate',
    ]);
    const vat = parts[4]?.call.body as Record<string, { items: unknown[] }>;
    expect(Object.keys(vat)).toEqual(['accounting-profiles', 'periods', 'entries', 'unavailable']);
    const practice = parts[0]?.call.body as Record<string, { items: unknown[] }>;
    expect(practice.clients?.items).toHaveLength(1);
    expect(practice.entities?.items).toHaveLength(1);
    expect(practice.unavailable).toEqual([]);
  });

  it('names a list whose module is off as unavailable', async () => {
    ctx = await firmApp();
    happyExport();
    ctx.upstream.answers['practice GET /v1/related-people'] = {
      status: 404,
      body: { code: 'not_found' },
    };
    await post(`/api/firm/v1/clients/${CLIENT}/exports`);
    const practice = ctx.upstream.seen.find((s) => s.call.path.endsWith('/parts/practice'))?.call
      .body as Record<string, unknown>;
    expect(practice.unavailable).toEqual(['related-people']);
    expect(practice['related-people']).toBeUndefined();
  });

  it('builds without the accounting of a firm that does not keep it here', async () => {
    ctx = await firmApp();
    happyExport();
    const { service, types } = EXPORT_PARTS.books;
    for (const type of types) {
      ctx.upstream.answers[`${service} GET /v1/${type}`] = {
        status: 404,
        body: { type: 'about:blank', title: 'Not found', status: 404, code: 'not_found' },
      };
    }
    const res = await post(`/api/firm/v1/clients/${CLIENT}/exports`);
    expect(res.statusCode).toBe(202);
    const books = ctx.upstream.seen.find((s) => s.call.path.endsWith('/parts/books'))?.call.body;
    expect(books).toEqual({
      unavailable: ['accounts', 'entries', 'bank-movements', 'assets', 'months', 'years'],
    });
  });

  it('is all or nothing: a failing service cancels the export and names the part', async () => {
    ctx = await firmApp();
    happyExport();
    ctx.upstream.answers['billing GET /v1/invoices'] = 'throw';
    const res = await post(`/api/firm/v1/clients/${CLIENT}/exports`);
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ code: 'export_incomplete', parts: ['billing'] });
    expect(ctx.upstream.seen.some((s) => s.call.method === 'DELETE')).toBe(true);
    expect(ctx.upstream.seen.some((s) => s.call.path.endsWith('/build'))).toBe(false);
  });

  it('passes on the refusal of document-service (flag off, not a partner) and checks the input', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document POST /v1/client-exports'] = {
      status: 403,
      body: { status: 403, code: 'partner_only' },
    };
    const res = await post(`/api/firm/v1/clients/${CLIENT}/exports`);
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('partner_only');
    expect(ctx.upstream.seen).toHaveLength(1);
    expect((await post('/api/firm/v1/clients/not-a-uuid/exports')).statusCode).toBe(400);
    expect(
      (await post(`/api/firm/v1/clients/${CLIENT}/exports`, { purpose: 'x' })).statusCode,
    ).toBe(400);
  });

  it('lists the exports and relays a download link', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document GET /v1/client-exports'] = { status: 200, body: { items: [] } };
    expect((await get(`/api/firm/v1/clients/${CLIENT}/exports`)).json()).toEqual({ items: [] });
    expect(ctx.upstream.seen[0]?.call.path).toBe(`/v1/client-exports?client=${CLIENT}`);
    const link = {
      url: 'https://s3.example/x',
      expiresInSeconds: 900,
      expiresAt: '2026-12-09T10:15:00.000Z',
    };
    ctx.upstream.answers[`document POST /v1/client-exports/${EXPORT}/link`] = {
      status: 200,
      body: link,
    };
    expect((await post(`/api/firm/v1/client-exports/${EXPORT}/link`)).json()).toEqual(link);
  });
});

describe('offboarding checklist (AF28)', () => {
  it('joins the client, open work, portal access and the hand-over export', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document GET /v1/client-exports'] = {
      status: 200,
      body: {
        items: [
          { id: 'e2', purpose: 'export', status: 'ready' },
          { id: 'e1', purpose: 'handover', status: 'ready' },
        ],
      },
    };
    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = {
      status: 200,
      body: record(CLIENT, 'leaving', { handoverDate: '2026-12-31' }),
    };
    ctx.upstream.answers['work GET /v1/jobs'] = page(
      record('j1', 'in_progress', { title: 'VAT November' }),
      record('j2', 'filed'),
    );
    ctx.upstream.answers['work GET /v1/tasks'] = page(record('t1', 'done'));
    ctx.upstream.answers['practice GET /v1/portal-access'] = page(record('p1', 'removed'));
    const res = await get(`/api/firm/v1/clients/${CLIENT}/offboarding`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ status: 'leaving', handoverDate: '2026-12-31', partial: [] });
    expect(body.export.id).toBe('e1');
    expect(body.openWork).toEqual([
      { id: 'j1', type: 'jobs', status: 'in_progress', title: 'VAT November' },
    ]);
    expect(body.steps).toEqual([
      { key: 'export', done: true },
      { key: 'work', done: false, count: 1 },
      { key: 'portal', done: true, count: 0 },
      { key: 'former', done: false },
    ]);
  });

  it('is 404 while the flag is off and names a service that did not answer', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['document GET /v1/client-exports'] = {
      status: 404,
      body: { code: 'not_found' },
    };
    expect((await get(`/api/firm/v1/clients/${CLIENT}/offboarding`)).statusCode).toBe(404);
    ctx.upstream.answers['document GET /v1/client-exports'] = { status: 200, body: { items: [] } };
    ctx.upstream.answers[`practice GET /v1/clients/${CLIENT}`] = {
      status: 200,
      body: record(CLIENT, 'former'),
    };
    ctx.upstream.answers['work GET /v1/jobs'] = 'throw';
    ctx.upstream.answers['work GET /v1/tasks'] = page();
    ctx.upstream.answers['practice GET /v1/portal-access'] = page();
    const body = (await get(`/api/firm/v1/clients/${CLIENT}/offboarding`)).json();
    expect(body.partial).toEqual(['work']);
    expect(body.steps.find((s: { key: string }) => s.key === 'work').done).toBe(false);
    expect(body.steps.find((s: { key: string }) => s.key === 'former').done).toBe(true);
  });
});

describe('access log client filter (AF28)', () => {
  it('passes clientId to audit-service and refuses one that is not a UUID', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['audit GET /v1/audit/firm'] = {
      status: 200,
      body: { items: [], nextCursor: null },
    };
    await get(`/api/firm/v1/access-log?clientId=${CLIENT}&limit=50`);
    expect(ctx.upstream.seen[0]?.call.path).toBe(`/v1/audit/firm?clientId=${CLIENT}&limit=50`);
    expect((await get('/api/firm/v1/access-log?clientId=ACME')).statusCode).toBe(400);
  });
});
