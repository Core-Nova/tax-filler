// V40: paid-plan refunds in the admin panel. The BFF forwards to billing-service with the admin's own token after its
// own role check (holders of `plans.refunds`: ADMIN); billing checks again and records the decision on `act`.
// Made-up ids and payment references only.
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AdminRefundsClient, RefundPageQuery } from '../src/clients/adminRefunds.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminRefundsService } from '../src/services/adminRefunds.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const NOW = Date.parse('2026-12-21T10:00:00Z');
const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };
const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const PURCHASE = '22222222-2222-4222-8222-222222222222';

const PAGE = {
  items: [
    {
      id: PURCHASE,
      accountId: ACCOUNT,
      planKey: 'test-plan',
      price: { amount: '30.00', currency: 'EUR' },
      status: 'withdrawn',
      concludedAt: '2026-12-20T10:00:00Z',
      withdrawnAt: '2026-12-21T10:00:00Z',
      refund: { amount: '30.00', currency: 'EUR' },
      refundStatus: 'owed',
    },
  ],
  nextCursor: null,
};

/** billing-service in miniature: calls are recorded with the token; answers can be set per test. */
class FakeBilling implements AdminRefundsClient {
  calls: { op: string; token: string; args: unknown[] }[] = [];
  paidAnswer: UpstreamResponse = { status: 200, body: { id: PURCHASE, status: 'withdrawn' } };
  listAnswer: UpstreamResponse = { status: 200, body: PAGE };

  waiting(token: string, query: RefundPageQuery) {
    this.calls.push({ op: 'waiting', token, args: [query] });
    return Promise.resolve(this.listAnswer);
  }
  ofAccount(token: string, accountId: string, query: RefundPageQuery) {
    this.calls.push({ op: 'ofAccount', token, args: [accountId, query] });
    return Promise.resolve(this.listAnswer);
  }
  recordPaid(token: string, accountId: string, purchaseId: string, reference: string) {
    this.calls.push({ op: 'recordPaid', token, args: [accountId, purchaseId, reference] });
    return Promise.resolve(this.paidAnswer);
  }
}

/** The sign-in `code` is `<ROLES>:<user>` ("ADMIN:admin-1"). */
const staffOidc: OidcClient = {
  ...oidc,
  authorizeUrl: (state: string) =>
    `http://identity.test/oauth2/authorize?client_id=taxfiller-admin&state=${state}`,
  exchangeCode: (code: string): Promise<TokenSet> =>
    Promise.resolve({
      accessToken: `access-${code}`,
      refreshToken: 'refresh-1',
      expiresInSeconds: 7200,
    }),
  verifyAccessToken: (token: string): Promise<Identity> => {
    const [roles = '', user = ''] = token.slice('access-'.length).split(':');
    return Promise.resolve({ userId: user, roles: roles.split('+') });
  },
};

let app: FastifyInstance;
let billing: FakeBilling;
const now = () => NOW;
const unused = {} as never;

beforeEach(async () => {
  billing = new FakeBilling();
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
    store: new MemorySessionStore(now),
    oidc: staffOidc,
    filing: unusedFiling,
    documents: unusedDocs,
    admin: {
      sessions: new AdminSessionService(staffOidc, new MemorySessionStore(now), {
        idleSeconds: 7200,
        maxMs: 28_800_000,
        now,
      }),
      proxy: new AdminProxyService(unused, unused, unused),
      refunds: new AdminRefundsService(billing),
    },
    now,
  });
});

afterEach(async () => {
  await app.close();
});

function jar(res: { cookies: { name: string; value: string }[] }) {
  return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
}

interface Staff {
  cookie: string;
  csrf: string;
}

async function signIn(code: string): Promise<Staff> {
  const login = await app.inject({
    method: 'GET',
    url: '/api/admin/auth/login',
    headers: ADMIN_HEADERS,
  });
  const state = jar(login)['tf_admin_login'] as string;
  const callback = await app.inject({
    method: 'GET',
    url: `/api/admin/auth/callback?code=${encodeURIComponent(code)}&state=${state}`,
    headers: { host: 'localhost:8088', cookie: `tf_admin_login=${state}` },
  });
  const cookie = `tf_admin=${jar(callback)['tf_admin'] ?? ''}`;
  const me = await app.inject({
    method: 'GET',
    url: '/api/admin/me',
    headers: { ...ADMIN_HEADERS, cookie },
  });
  return { cookie, csrf: me.json<{ csrfToken: string }>().csrfToken };
}

function call(who: Staff, method: 'GET' | 'POST', url: string, body?: unknown, csrf = true) {
  return app.inject({
    method,
    url,
    headers: {
      ...ADMIN_HEADERS,
      cookie: who.cookie,
      ...(csrf ? { 'x-csrf-token': who.csrf } : {}),
    },
    ...(body !== undefined ? { payload: body as Record<string, unknown> } : {}),
  });
}

const PAY_URL = `/api/admin/accounts/${ACCOUNT}/plan-purchases/${PURCHASE}/refund-payment`;

describe('admin paid-plan refunds (V40)', () => {
  it('forwards both lists with paging and the admin’s own token, and relays the page', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const waiting = await call(admin, 'GET', '/api/admin/plan-refunds?limit=20&cursor=abc');
    expect(waiting.statusCode).toBe(200);
    expect(waiting.json()).toEqual(PAGE);
    const ofAccount = await call(admin, 'GET', `/api/admin/accounts/${ACCOUNT}/plan-purchases`);
    expect(ofAccount.statusCode).toBe(200);
    expect(billing.calls).toEqual([
      { op: 'waiting', token: 'access-ADMIN:admin-1', args: [{ limit: 20, cursor: 'abc' }] },
      { op: 'ofAccount', token: 'access-ADMIN:admin-1', args: [ACCOUNT, {}] },
    ]);
  });

  it('records a refund paid with the reference as typed, answering 204', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const res = await call(admin, 'POST', PAY_URL, { reference: 'TRF-2027-0001' });
    expect(res.statusCode).toBe(204);
    expect(billing.calls).toEqual([
      {
        op: 'recordPaid',
        token: 'access-ADMIN:admin-1',
        args: [ACCOUNT, PURCHASE, 'TRF-2027-0001'],
      },
    ]);
  });

  it('needs the CSRF token to record a payment', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const res = await call(admin, 'POST', PAY_URL, { reference: 'TRF-1' }, false);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'csrf_token_invalid' });
    expect(billing.calls).toEqual([]);
  });

  it('refuses a bad reference, a bad id, an unknown field or a limit out of range before billing', async () => {
    const admin = await signIn('ADMIN:admin-1');
    for (const reference of ['', 'has spaces', '-starts-with-dash', 'x'.repeat(65), 'TRF/1']) {
      expect((await call(admin, 'POST', PAY_URL, { reference })).statusCode).toBe(400);
    }
    expect((await call(admin, 'POST', PAY_URL, { reference: 'TRF-1', note: 'x' })).statusCode).toBe(
      400,
    );
    const badId = `/api/admin/accounts/not-a-uuid/plan-purchases/${PURCHASE}/refund-payment`;
    expect((await call(admin, 'POST', badId, { reference: 'TRF-1' })).statusCode).toBe(400);
    expect((await call(admin, 'GET', '/api/admin/plan-refunds?limit=500')).statusCode).toBe(400);
    expect((await call(admin, 'GET', '/api/admin/plan-refunds?email=a@b.c')).statusCode).toBe(400);
    expect((await call(admin, 'GET', '/api/admin/accounts/x/plan-purchases')).statusCode).toBe(400);
    expect(billing.calls).toEqual([]);
  });

  it('keeps billing’s problem codes: nothing owed, not found or flag off; a 5xx or 401 is 502', async () => {
    const admin = await signIn('ADMIN:admin-1');
    billing.paidAnswer = { status: 409, body: { code: 'no_refund_owed' } };
    const owed = await call(admin, 'POST', PAY_URL, { reference: 'TRF-1' });
    expect(owed.statusCode).toBe(409);
    expect(owed.json()).toMatchObject({ code: 'no_refund_owed' });
    billing.paidAnswer = { status: 404, body: { code: 'not_found' } };
    expect((await call(admin, 'POST', PAY_URL, { reference: 'TRF-1' })).json()).toMatchObject({
      code: 'not_found',
    });
    billing.listAnswer = { status: 404, body: { code: 'not_found' } };
    expect((await call(admin, 'GET', '/api/admin/plan-refunds')).statusCode).toBe(404);
    billing.paidAnswer = { status: 503, body: { code: 'audit_unavailable' } };
    const down = await call(admin, 'POST', PAY_URL, { reference: 'TRF-1' });
    expect(down.statusCode).toBe(502);
    billing.listAnswer = { status: 401, body: { code: 'invalid_token' } };
    expect((await call(admin, 'GET', '/api/admin/plan-refunds')).statusCode).toBe(502);
  });

  it.each(['SUPPORT', 'ANALYST'])('refuses %s before calling billing', async (role) => {
    const staff = await signIn(`${role}:staff-1`);
    for (const [method, url, body] of [
      ['GET', '/api/admin/plan-refunds', undefined],
      ['GET', `/api/admin/accounts/${ACCOUNT}/plan-purchases`, undefined],
      ['POST', PAY_URL, { reference: 'TRF-1' }],
    ] as const) {
      const res = await call(staff, method, url, body);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'staff_role_required' });
    }
    expect(billing.calls).toEqual([]);
  });

  it('is not served without a session or to another origin', async () => {
    const noSession = await app.inject({
      method: 'GET',
      url: '/api/admin/plan-refunds',
      headers: ADMIN_HEADERS,
    });
    expect(noSession.statusCode).toBe(401);
    const otherOrigin = await app.inject({
      method: 'GET',
      url: '/api/admin/plan-refunds',
      headers: { host: 'localhost:8080', origin: 'http://localhost:8082' },
    });
    expect(otherOrigin.statusCode).toBe(404);
    expect(billing.calls).toEqual([]);
  });
});
