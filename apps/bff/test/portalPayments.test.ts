import { afterEach, describe, expect, it } from 'vitest';
import type { PortalAccessChanged } from '../src/models/portal.js';
import {
  CLIENT,
  CSRF,
  FIRM,
  JOB,
  KEY,
  MEMBER,
  cookie,
  firmApp,
  jwt,
  memberToken,
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const contactToken = jwt({ ws: FIRM, ws_roles: ['contact'] });
const write = { cookie, 'x-csrf-token': CSRF };
const METHOD = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const OTHER_CLIENT = '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e';

const access: PortalAccessChanged = {
  eventId: KEY,
  occurredAt: '2026-12-09T09:00:00Z',
  firmId: FIRM,
  portalAccessId: '8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f',
  clientId: CLIENT,
  contactId: '9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a',
  accountId: MEMBER,
  active: true,
  rights: ['pay'],
  entityIds: [],
};

async function portalApp() {
  const app = await firmApp(contactToken);
  await app.portalAccess.apply(access);
  return app;
}

const call = (method: 'GET' | 'POST' | 'DELETE', url: string, extra = {}, payload?: object) =>
  ctx.app.inject({
    method,
    url,
    headers: method === 'GET' ? { cookie } : { ...write, ...extra },
    ...(payload ? { payload } : {}),
  });

describe('portal saved payment methods (AF40)', () => {
  it('lists, saves and removes methods through billing-service with the contact token', async () => {
    ctx = await portalApp();
    ctx.upstream.answers['billing GET /v1/portal/payment-methods'] = {
      status: 200,
      body: { items: [], offered: ['card'] },
    };
    ctx.upstream.answers['billing POST /v1/portal/payment-methods'] = {
      status: 201,
      body: { method: { id: METHOD, status: 'pending' }, setupUrl: 'https://pay.example/setup/1' },
    };
    ctx.upstream.answers[`billing DELETE /v1/portal/payment-methods/${METHOD}`] = {
      status: 204,
      body: undefined,
    };
    expect((await call('GET', '/api/portal/v1/payment-methods')).json()).toEqual({
      items: [],
      offered: ['card'],
    });
    const saved = await call(
      'POST',
      '/api/portal/v1/payment-methods',
      {},
      {
        clientId: CLIENT,
        kind: 'card',
      },
    );
    expect(saved.statusCode).toBe(201);
    expect(saved.json().setupUrl).toBe('https://pay.example/setup/1');
    expect((await call('DELETE', `/api/portal/v1/payment-methods/${METHOD}`)).statusCode).toBe(204);
    expect(ctx.upstream.seen.map((s) => `${s.call.method} ${s.call.path}`)).toEqual([
      'GET /v1/portal/payment-methods',
      'POST /v1/portal/payment-methods',
      `DELETE /v1/portal/payment-methods/${METHOD}`,
    ]);
    expect(ctx.upstream.seen[1]?.call.body).toEqual({ clientId: CLIENT, kind: 'card' });
  });

  it('refuses a card number, an unknown kind or another client group before billing-service', async () => {
    ctx = await portalApp();
    const url = '/api/portal/v1/payment-methods';
    const withCard = { clientId: CLIENT, kind: 'card', number: '4242424242424242' };
    expect((await call('POST', url, {}, withCard)).statusCode).toBe(400);
    expect((await call('POST', url, {}, { clientId: CLIENT, kind: 'cheque' })).statusCode).toBe(
      400,
    );
    expect((await call('POST', url, {}, { clientId: OTHER_CLIENT, kind: 'card' })).statusCode).toBe(
      404,
    );
    expect((await call('DELETE', `${url}/not-a-uuid`)).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });

  it('a charge needs an Idempotency-Key, passes it on and relays the pending attempt and refusals', async () => {
    ctx = await portalApp();
    const path = `/v1/portal/invoices/${JOB}/charges`;
    const url = `/api/portal/v1/invoices/${JOB}/charges`;
    const body = { paymentMethodId: METHOD };
    expect((await call('POST', url, {}, body)).statusCode).toBe(400);
    ctx.upstream.answers[`billing POST ${path}`] = {
      status: 202,
      body: { id: KEY, status: 'pending', amount: { amount: '120.00', currency: 'EUR' } },
    };
    const res = await call('POST', url, { 'idempotency-key': KEY }, body);
    expect(res.statusCode).toBe(202);
    expect(res.json().status).toBe('pending');
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'billing',
      call: { method: 'POST', path, body, headers: { 'idempotency-key': KEY } },
    });
    const busy = { type: 'x', title: 'Busy', status: 409, code: 'payment_in_progress' };
    ctx.upstream.answers[`billing POST ${path}`] = { status: 409, body: busy };
    expect((await call('POST', url, { 'idempotency-key': KEY }, body)).json().code).toBe(
      'payment_in_progress',
    );
    ctx.upstream.answers[`billing GET /v1/portal/invoices/${JOB}/attempts`] = {
      status: 200,
      body: { items: [] },
    };
    expect((await call('GET', `/api/portal/v1/invoices/${JOB}/attempts`)).json()).toEqual({
      items: [],
    });
  });

  it('a firm member has no portal payment routes', async () => {
    ctx = await firmApp(memberToken);
    await ctx.portalAccess.apply(access);
    expect((await call('GET', '/api/portal/v1/payment-methods')).statusCode).toBe(404);
    expect(ctx.upstream.seen).toEqual([]);
  });
});

describe("the firm's billing settings (AF40)", () => {
  it('reads and changes them in billing-service with the member token, bounded here', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['billing GET /v1/settings'] = {
      status: 200,
      body: { pauseOnOverdue: false, overdueDays: 0, debitNoticeDays: 14 },
    };
    ctx.upstream.answers['billing PUT /v1/settings'] = {
      status: 200,
      body: { pauseOnOverdue: true, overdueDays: 7, debitNoticeDays: 14 },
    };
    const url = '/api/firm/v1/billing-settings';
    expect((await call('GET', url)).json().debitNoticeDays).toBe(14);
    const change = { pauseOnOverdue: true, overdueDays: 7 };
    const put = await ctx.app.inject({ method: 'PUT', url, headers: write, payload: change });
    expect(put.json().pauseOnOverdue).toBe(true);
    expect(ctx.upstream.seen.at(-1)).toMatchObject({
      service: 'billing',
      call: { method: 'PUT', path: '/v1/settings', body: change },
    });
    const bad = await ctx.app.inject({
      method: 'PUT',
      url,
      headers: write,
      payload: { overdueDays: 400, extra: 1 },
    });
    expect(bad.statusCode).toBe(400);
    expect(ctx.upstream.seen).toHaveLength(2);
  });
});
