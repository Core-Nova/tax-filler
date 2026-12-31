// V14, V31: the plans on offer, paid plans and the online withdrawal. The BFF hides the routes while `billing.withdrawal` is off, refuses them
// while an accountant acts for a client, passes the person's own token, the body and the Idempotency-Key on, and
// relays billing's answer and refusal codes; the refund amount reaches the client untouched.
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { IdentityDelegationClient } from '../src/clients/delegation.js';
import type { PlansClient } from '../src/clients/plans.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { PlanLanguage, PlanPurchaseInput, PlanWithdrawalInput } from '../src/models/plans.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { PlansService } from '../src/services/plans.js';
import { type ActingContext, MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs, unusedFiling } from './finishHarness.js';
import { OpenApiContract } from './contract/openapi.js';

const CLOCK = Date.parse('2026-12-21T10:00:00Z');
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const KEY = '5b9f4c6e-0a1d-4f7b-9c1e-2d3a4b5c6d7e';
const MONEY = { amount: '48.35', currency: 'EUR' };
const PURCHASE = {
  id: ID,
  planKey: 'plus',
  price: { amount: '60.00', currency: 'EUR' },
  status: 'withdrawn',
  concludedAt: '2026-12-20T09:00:00Z',
  withdrawalEndsAt: '2027-01-04T22:00:00Z',
  serviceStartsAt: '2026-12-20T09:00:00Z',
  canWithdraw: false,
  withdrawal: {
    statementVersion: '2026-12',
    receivedAt: '2026-12-21T10:00:00Z',
    refund: MONEY,
    refundStatus: 'paid',
    refundPaidAt: '2026-12-21T12:00:00Z',
  },
  termsVersion: '2026-12',
  performedAt: '2026-12-21T09:00:00Z',
};
/** Billing's catalogue answer: the price stays the decimal string billing wrote (a float would print 19.9). */
const OFFERS = {
  items: [
    {
      key: 'plus',
      price: { amount: '19.90', currency: 'EUR' },
      termDays: 365,
      termsVersion: '2026-12',
    },
  ],
};

interface Call {
  op: string;
  token: string;
  args: unknown[];
}

class FakePlans implements PlansClient {
  calls: Call[] = [];
  answer: UpstreamResponse | 'throw' = { status: 200, body: { items: [PURCHASE] } };
  private reply(op: string, token: string, ...args: unknown[]) {
    this.calls.push({ op, token, args });
    if (this.answer === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(this.answer);
  }
  offers(token: string) {
    return this.reply('offers', token);
  }
  list(token: string) {
    return this.reply('list', token);
  }
  purchase(token: string, body: PlanPurchaseInput, key: string | undefined) {
    return this.reply('purchase', token, body, key);
  }
  withdraw(token: string, id: string, body: PlanWithdrawalInput) {
    return this.reply('withdraw', token, id, body);
  }
  checkout(token: string, id: string) {
    return this.reply('checkout', token, id);
  }
  terms(token: string, key: string, version: string, language: PlanLanguage) {
    return this.reply('terms', token, key, version, language);
  }
  confirmation(token: string, id: string, language: PlanLanguage) {
    return this.reply('confirmation', token, id, language);
  }
  end(token: string, id: string) {
    return this.reply('end', token, id);
  }
  closingCheck(token: string) {
    return this.reply('closingCheck', token);
  }
}

/** Delegation identity that must never be asked: the acting test writes the context to the store. */
const noDelegationCalls = new Proxy({} as IdentityDelegationClient, {
  get: () => () => Promise.reject(new Error('delegation identity is not called here')),
});

const ACTING: ActingContext = {
  grantId: '6b0c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  clientUserId: '7f6c1b0e-6b0e-4f0e-9a52-0c1c2d3e4f50',
  accessToken: 'acting-token-marker',
  expiresAt: CLOCK + 300_000,
  grantExpiresAt: null,
  scopes: ['case:read'],
  taxYears: [2025],
};

const contract = new OpenApiContract('bff.yaml');
const config = loadConfig({ LOG_LEVEL: 'silent' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
let app: FastifyInstance;
let store: MemorySessionStore;
let billing: FakePlans;
let flagOn: boolean;

beforeEach(async () => {
  flagOn = true;
  billing = new FakePlans();
  store = new MemorySessionStore(() => CLOCK);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: 'access-session',
      refreshToken: 'r',
      accessExpiresAt: CLOCK + 600_000,
      csrfToken: CSRF,
      createdAt: CLOCK,
      lastSeenAt: CLOCK,
    },
    1800,
  );
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    plans: new PlansService(billing, { enabled: () => Promise.resolve(flagOn) }),
    delegation: {
      delegations: new DelegationService(noDelegationCalls),
      acting: new ActingService(noDelegationCalls, store, { idleSeconds: 1800, now: () => CLOCK }),
    },
    now: () => CLOCK,
  });
});

const inject = async (method: 'GET' | 'POST', url: string, payload?: object, extra = {}) =>
  await app.inject({
    method,
    url,
    headers: { ...headers, ...extra },
    ...(payload ? { payload } : {}),
  });
const checkout = async (id = ID) => await inject('POST', `/api/v1/plan-purchases/${id}/checkout`);
const STATEMENT = { statementVersion: '2027-01', consumerName: 'Проба Примерна' };
const withdraw = async (payload: object = STATEMENT) =>
  await inject('POST', `/api/v1/plan-purchases/${ID}/withdrawal`, payload);

describe('flag billing.withdrawal', () => {
  it('is 404 on all four routes while off, and billing is not asked', async () => {
    flagOn = false;
    for (const res of [
      await inject('GET', '/api/v1/plans'),
      await inject('GET', '/api/v1/plan-purchases'),
      await inject('POST', '/api/v1/plan-purchases', { planKey: 'plus' }),
      await withdraw(),
    ]) {
      expect(res.statusCode).toBe(404);
      expect(res.json<{ code: string }>().code).toBe('not_found');
    }
    expect(billing.calls).toEqual([]);
  });
});

describe('who may call', () => {
  it('needs a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/plan-purchases' });
    expect(res.statusCode).toBe(401);
    expect(billing.calls).toEqual([]);
  });

  it('refuses a request made while an accountant acts for a client', async () => {
    const service = new PlansService(billing, { enabled: () => Promise.resolve(true) });
    const who = { userId: 'user-1', roles: ['ACCOUNTANT'], token: 'acting-token', acting: true };
    for (const outcome of [
      await service.offers(who),
      await service.list(who),
      await service.purchase(who, { planKey: 'plus' }, undefined),
      await service.withdraw(who, ID, { statementVersion: '2026-12' }),
    ]) {
      expect(outcome).toMatchObject({ ok: false, status: 403, code: 'owner_in_person_required' });
    }
    expect(billing.calls).toEqual([]);
  });

  it('refuses all four routes while the browser session acts for a client, before billing is asked', async () => {
    await store.setActing('sess-1', ACTING, 1800);
    const offers = await inject('GET', '/api/v1/plans');
    const list = await inject('GET', '/api/v1/plan-purchases');
    const purchase = await inject('POST', '/api/v1/plan-purchases', { planKey: 'plus' });
    const withdrawal = await withdraw();
    for (const res of [offers, list, purchase, withdrawal]) {
      expect(res.statusCode).toBe(403);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.json<{ code: string }>().code).toBe('owner_in_person_required');
    }
    contract.check('get', '/api/v1/plans', offers);
    contract.check('get', '/api/v1/plan-purchases', list);
    contract.check('post', '/api/v1/plan-purchases', purchase);
    contract.check('post', '/api/v1/plan-purchases/{id}/withdrawal', withdrawal);
    expect(billing.calls).toEqual([]);
    await store.deleteActing('sess-1');
    expect((await inject('GET', '/api/v1/plan-purchases')).statusCode).toBe(200);
    expect(billing.calls).toEqual([{ op: 'list', token: 'access-session', args: [] }]);
  });

  it('relays billing refusing a delegated token', async () => {
    billing.answer = { status: 403, body: { code: 'owner_in_person_required' } };
    const res = await inject('GET', '/api/v1/plan-purchases');
    expect(res.statusCode).toBe(403);
    expect(res.json<{ code: string }>().code).toBe('owner_in_person_required');
  });
});

describe('the plans on offer', () => {
  it('passes the person own token and billing catalogue on as it comes, not cached', async () => {
    billing.answer = { status: 200, body: OFFERS };
    const res = await inject('GET', '/api/v1/plans');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual(OFFERS);
    expect(res.body).toContain('"amount":"19.90"');
    expect(billing.calls).toEqual([{ op: 'offers', token: 'access-session', args: [] }]);
  });

  it('relays an empty catalogue and an outage', async () => {
    billing.answer = { status: 200, body: { items: [] } };
    expect((await inject('GET', '/api/v1/plans')).json()).toEqual({ items: [] });
    billing.answer = 'throw';
    expect((await inject('GET', '/api/v1/plans')).statusCode).toBe(502);
  });

  it('needs a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/plans' });
    expect(res.statusCode).toBe(401);
    expect(billing.calls).toEqual([]);
  });
});

describe('the list', () => {
  it('passes the person own token and billing answer on, not cached', async () => {
    const res = await inject('GET', '/api/v1/plan-purchases');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({ items: [PURCHASE] });
    expect(billing.calls).toEqual([{ op: 'list', token: 'access-session', args: [] }]);
  });
});

describe('the purchase', () => {
  const both = {
    planKey: 'plus',
    expressRequest: { textVersion: '2026-12' },
    withdrawalAcknowledgement: { textVersion: '2026-12' },
  };

  it('passes the body and the Idempotency-Key on and answers 201', async () => {
    billing.answer = { status: 201, body: PURCHASE };
    const res = await inject('POST', '/api/v1/plan-purchases', both, { 'idempotency-key': KEY });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual(PURCHASE);
    expect(billing.calls).toEqual([{ op: 'purchase', token: 'access-session', args: [both, KEY] }]);
  });

  it('passes the terms version the person was shown on with the plan key', async () => {
    billing.answer = { status: 201, body: PURCHASE };
    const body = { planKey: 'plus', termsVersion: '2026-12' };
    const res = await inject('POST', '/api/v1/plan-purchases', body, { 'idempotency-key': KEY });
    expect(res.statusCode).toBe(201);
    expect(billing.calls).toEqual([{ op: 'purchase', token: 'access-session', args: [body, KEY] }]);
  });

  it('keeps the codes of billing: unknown plan or version, a missing consent, changed terms', async () => {
    for (const [status, code] of [
      [400, 'unknown_plan'],
      [400, 'unknown_version'],
      [400, 'required'],
      [409, 'plan_terms_changed'],
    ] as const) {
      billing.answer = { status, body: { code, message: 'internal detail marker' } };
      const res = await inject('POST', '/api/v1/plan-purchases', { planKey: 'plus' });
      expect(res.statusCode).toBe(status);
      expect(res.json<{ code: string }>().code).toBe(code);
      expect(res.body).not.toContain('marker');
      contract.check('post', '/api/v1/plan-purchases', res);
    }
  });

  it('sends no key when none was given, and accepts a purchase with neither consent', async () => {
    billing.answer = { status: 201, body: PURCHASE };
    await inject('POST', '/api/v1/plan-purchases', { planKey: 'plus' });
    expect(billing.calls[0]?.args).toEqual([{ planKey: 'plus' }, undefined]);
  });

  it('rejects one consent without the other, unknown fields and a bad key before billing', async () => {
    const bad = [
      { planKey: 'plus', expressRequest: { textVersion: '2026-12' } },
      { ...both, extra: 1 },
      { planKey: 'Plus!' },
      { ...both, expressRequest: { textVersion: '' } },
      { planKey: 'plus', termsVersion: '' },
      { planKey: 'plus', termsVersion: 'bad version!' },
    ];
    for (const payload of bad) {
      const res = await inject('POST', '/api/v1/plan-purchases', payload);
      expect(res.statusCode).toBe(400);
      expect(res.json<{ code: string }>().code).toBe('validation_failed');
    }
    const key = await inject('POST', '/api/v1/plan-purchases', both, { 'idempotency-key': 'x' });
    expect(key.statusCode).toBe(400);
    expect(billing.calls).toEqual([]);
  });

  it('needs the CSRF token of a cookie session', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/plan-purchases',
      headers: { cookie: headers.cookie },
      payload: both,
    });
    expect(res.statusCode).toBe(403);
    expect(billing.calls).toEqual([]);
  });
});

describe('the withdrawal', () => {
  it('passes the statement version and the name on and relays the refund as billing wrote it', async () => {
    billing.answer = { status: 200, body: PURCHASE };
    const res = await withdraw();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(PURCHASE);
    expect(res.json<{ withdrawal: { refund: unknown } }>().withdrawal.refund).toEqual(MONEY);
    expect(billing.calls).toEqual([
      { op: 'withdraw', token: 'access-session', args: [ID, STATEMENT] },
    ]);
  });

  it('refuses a name billing would not take, and lets an older app without one reach billing', async () => {
    for (const consumerName of ['', '  ', 'a@b.test', 'Проба 100', 'а'.repeat(121)]) {
      const res = await withdraw({ ...STATEMENT, consumerName });
      expect(res.statusCode).toBe(400);
      expect(res.json<{ code: string }>().code).toBe('validation_failed');
    }
    expect(billing.calls).toEqual([]);
    billing.answer = { status: 400, body: { code: 'unknown_version' } };
    expect((await withdraw({ statementVersion: '2026-12' })).json<{ code: string }>().code).toBe(
      'unknown_version',
    );
    expect(billing.calls[0]?.args).toEqual([ID, { statementVersion: '2026-12' }]);
  });

  it('keeps the codes of billing: period over, right ended, unknown version, another account', async () => {
    for (const [status, code] of [
      [409, 'withdrawal_period_over'],
      [409, 'withdrawal_right_ended'],
      [400, 'unknown_version'],
      [404, 'not_found'],
    ] as const) {
      billing.answer = { status, body: { code, message: 'internal detail marker' } };
      const res = await withdraw();
      expect(res.statusCode).toBe(status);
      expect(res.json<{ code: string }>().code).toBe(code);
      expect(res.body).not.toContain('marker');
    }
  });

  it('turns an outage into 502 and a service 401 into 502, never into the person own 401', async () => {
    billing.answer = 'throw';
    const down = await withdraw();
    expect(down.statusCode).toBe(502);
    expect(down.json<{ code: string }>().code).toBe('upstream_error');
    billing.answer = { status: 401, body: {} };
    expect((await withdraw()).statusCode).toBe(502);
  });

  it('checks the id and the body before billing', async () => {
    const notId = await inject('POST', '/api/v1/plan-purchases/not-an-id/withdrawal', {
      statementVersion: '2026-12',
    });
    expect(notId.statusCode).toBe(404);
    for (const payload of [{}, { statementVersion: '' }, { statementVersion: '2026-12', x: 1 }]) {
      expect((await withdraw(payload)).statusCode).toBe(400);
    }
    expect(billing.calls).toEqual([]);
  });
});

describe('paying on the provider page (V31)', () => {
  const LINK = {
    amount: { amount: '19.90', currency: 'EUR' },
    checkoutUrl: 'https://pay.example.test/checkout/0f8fad5b-d9cb-469f-a165-70867728950e',
  };

  it('passes the person own token and the id on and relays the page and the price as billing wrote them', async () => {
    billing.answer = { status: 200, body: LINK };
    const res = await checkout();
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual(LINK);
    expect(res.body).toContain('"amount":"19.90"');
    expect(billing.calls).toEqual([{ op: 'checkout', token: 'access-session', args: [ID] }]);
    contract.check('post', '/api/v1/plan-purchases/{id}/checkout', res);
  });

  it('keeps the codes of billing: nothing due, no provider, provider unavailable', async () => {
    for (const [status, code] of [
      [409, 'payment_not_due'],
      [404, 'not_found'],
      [503, 'provider_unavailable'],
    ] as const) {
      billing.answer = { status, body: { code, message: 'internal detail marker' } };
      const res = await checkout();
      expect(res.statusCode).toBe(status);
      expect(res.json<{ code: string }>().code).toBe(code);
      expect(res.body).not.toContain('marker');
      contract.check('post', '/api/v1/plan-purchases/{id}/checkout', res);
    }
  });

  it('checks the id, the flag, the session, CSRF and acting before billing', async () => {
    expect((await checkout('not-an-id')).statusCode).toBe(404);
    flagOn = false;
    expect((await checkout()).statusCode).toBe(404);
    flagOn = true;
    const noCsrf = await app.inject({
      method: 'POST',
      url: `/api/v1/plan-purchases/${ID}/checkout`,
      headers: { cookie: headers.cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
    await store.setActing('sess-1', ACTING, 1800);
    const acting = await checkout();
    expect(acting.statusCode).toBe(403);
    expect(acting.json<{ code: string }>().code).toBe('owner_in_person_required');
    expect(billing.calls).toEqual([]);
  });

  it('relays where paying for a purchase stands, untouched', async () => {
    const due = {
      ...PURCHASE,
      status: 'active',
      withdrawal: undefined,
      payment: { status: 'due' },
    };
    billing.answer = { status: 200, body: { items: [due] } };
    const res = await inject('GET', '/api/v1/plan-purchases');
    expect(res.json<{ items: { payment: unknown }[] }>().items[0]?.payment).toEqual({
      status: 'due',
    });
    contract.check('get', '/api/v1/plan-purchases', res);
  });
});

describe('answers fit bff.yaml', () => {
  it('the plans on offer, the list, the purchase and the withdrawal', async () => {
    billing.answer = { status: 200, body: OFFERS };
    contract.check('get', '/api/v1/plans', await inject('GET', '/api/v1/plans'));
    billing.answer = { status: 200, body: { items: [PURCHASE] } };
    contract.check('get', '/api/v1/plan-purchases', await inject('GET', '/api/v1/plan-purchases'));
    billing.answer = { status: 201, body: PURCHASE };
    contract.check(
      'post',
      '/api/v1/plan-purchases',
      await inject('POST', '/api/v1/plan-purchases', { planKey: 'plus' }),
    );
    billing.answer = { status: 200, body: PURCHASE };
    contract.check('post', '/api/v1/plan-purchases/{id}/withdrawal', await withdraw());
    billing.answer = { status: 409, body: { code: 'withdrawal_period_over' } };
    contract.check('post', '/api/v1/plan-purchases/{id}/withdrawal', await withdraw());
    billing.answer = { status: 409, body: { code: 'withdrawal_right_ended' } };
    contract.check('post', '/api/v1/plan-purchases/{id}/withdrawal', await withdraw());
  });
});

describe('the contract of a plan: terms, confirmation, ending and the check before a deletion (V42)', () => {
  const routes = [
    ['GET', '/api/v1/plans/plus/terms/2026-12?language=en', 'terms', ['plus', '2026-12', 'en']],
    ['GET', `/api/v1/plan-purchases/${ID}/confirmation`, 'confirmation', [ID, 'bg']],
    ['POST', `/api/v1/plan-purchases/${ID}/termination`, 'end', [ID]],
    ['GET', '/api/v1/plan-purchases/closing-check', 'closingCheck', []],
  ] as const;

  it.each(routes)(
    '%s %s passes on to billing with the own token',
    async (method, url, op, args) => {
      const res = await app.inject({ method, url, headers });
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(billing.calls).toEqual([{ op, token: 'access-session', args: [...args] }]);
    },
  );

  it.each(routes)('%s %s is 404 with the flag off and 403 while acting', async (method, url) => {
    flagOn = false;
    expect((await app.inject({ method, url, headers })).statusCode).toBe(404);
    flagOn = true;
    await store.setActing('sess-1', ACTING, 1800);
    const acting = await app.inject({ method, url, headers });
    expect(acting.statusCode).toBe(403);
    expect(acting.json<{ code: string }>().code).toBe('owner_in_person_required');
    expect(billing.calls).toEqual([]);
  });

  it('checks the id, the language and CSRF, and keeps billing codes', async () => {
    const bad = await app.inject({ url: '/api/v1/plan-purchases/nope/confirmation', headers });
    expect(bad.statusCode).toBe(404);
    const language = `/api/v1/plan-purchases/${ID}/confirmation?language=de`;
    expect((await app.inject({ url: language, headers })).statusCode).toBe(400);
    const end = `/api/v1/plan-purchases/${ID}/termination`;
    const noCsrf = await app.inject({
      method: 'POST',
      url: end,
      headers: { cookie: headers.cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(billing.calls).toEqual([]);
    billing.answer = { status: 409, body: { code: 'plan_withdrawn' } };
    const refused = await app.inject({ method: 'POST', url: end, headers });
    expect(refused.json<{ code: string }>().code).toBe('plan_withdrawn');
  });

  it('passes the named return of a one-return plan on and keeps the field codes', async () => {
    billing.answer = {
      status: 400,
      body: { code: 'validation_failed', errors: [{ field: 'taxYear', code: 'required' }] },
    };
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/plan-purchases',
      headers,
      payload: { planKey: 'plus', taxYear: 2026, country: 'BG' },
    });
    expect(billing.calls[0]?.args[0]).toEqual({ planKey: 'plus', taxYear: 2026, country: 'BG' });
    expect(res.json()).toMatchObject({ errors: [{ field: 'taxYear', code: 'required' }] });
  });
});
