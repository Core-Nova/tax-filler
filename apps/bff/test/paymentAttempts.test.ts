import { afterEach, describe, expect, it } from 'vitest';
import type { PortalAccessChanged } from '../src/models/portal.js';
import { relayAttempt, safeActionUrl } from '../src/services/paymentAttempts.js';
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
  type FirmApp,
} from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const METHOD = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const write = { cookie, 'x-csrf-token': CSRF, 'idempotency-key': KEY };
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
const attempt = (extra: object) => ({
  id: KEY,
  invoiceId: JOB,
  paymentMethodId: METHOD,
  kind: 'charge',
  amount: { amount: '120.00', currency: 'EUR' },
  createdAt: '2026-12-09T09:00:00Z',
  updatedAt: '2026-12-09T09:00:00Z',
  ...extra,
});
const policy = { hosts: ['pay.example'], allowLocalHttp: false };
const chargePath = `/v1/portal/invoices/${JOB}/charges`;

async function charge(upstreamBody: object, actionUrls?: typeof policy) {
  ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }), 2000, actionUrls);
  await ctx.portalAccess.apply(access);
  ctx.upstream.answers[`billing POST ${chargePath}`] = { status: 202, body: upstreamBody };
  return ctx.app.inject({
    method: 'POST',
    url: `/api/portal/v1/invoices/${JOB}/charges`,
    headers: write,
    payload: { paymentMethodId: METHOD },
  });
}

describe('portal charges carry the provider answer (OP14)', () => {
  it('relays a pending charge as sent', async () => {
    const res = await charge(attempt({ status: 'pending' }), policy);
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual(attempt({ status: 'pending' }));
  });

  it('relays a charge declined at once with its reason', async () => {
    const body = attempt({ status: 'failed', failureReason: 'card_declined' });
    const res = await charge(body, policy);
    expect(res.json()).toMatchObject({ status: 'failed', failureReason: 'card_declined' });
  });

  it('relays requires_action with its address on an allowed host', async () => {
    const url = 'https://pay.example/step/1';
    const res = await charge(attempt({ status: 'requires_action', actionUrl: url }), policy);
    expect(res.json()).toMatchObject({ status: 'requires_action', actionUrl: url });
  });

  it('drops the address when the allow list is empty and still shows the status', async () => {
    const body = attempt({ status: 'requires_action', actionUrl: 'https://pay.example/step/1' });
    const res = await charge(body);
    expect(res.json().status).toBe('requires_action');
    expect(res.json()).not.toHaveProperty('actionUrl');
  });

  it('lists attempts with the later authentication failure and checks each address', async () => {
    ctx = await firmApp(jwt({ ws: FIRM, ws_roles: ['contact'] }), 2000, policy);
    await ctx.portalAccess.apply(access);
    ctx.upstream.answers[`billing GET /v1/portal/invoices/${JOB}/attempts`] = {
      status: 200,
      body: {
        items: [
          attempt({ status: 'failed', failureReason: 'authentication_failed' }),
          attempt({ status: 'requires_action', actionUrl: 'https://evil.example/x' }),
          attempt({ status: 'requires_action', actionUrl: 'https://pay.example/ok' }),
        ],
      },
    };
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/portal/v1/invoices/${JOB}/attempts`,
      headers: { cookie },
    });
    const items = res.json().items;
    expect(items[0].failureReason).toBe('authentication_failed');
    expect(items[1]).not.toHaveProperty('actionUrl');
    expect(items[2].actionUrl).toBe('https://pay.example/ok');
  });
});

describe('safeActionUrl', () => {
  const dev = { hosts: ['localhost', 'pay.example'], allowLocalHttp: true };
  it.each([
    ['https://pay.example/a', policy, true],
    ['HTTPS://PAY.EXAMPLE/a', policy, true],
    ['http://pay.example/a', policy, false],
    ['https://evil.example/a', policy, false],
    ['https://pay.example.evil.example/a', policy, false],
    ['https://user:pw@pay.example/a', policy, false],
    ['javascript:alert(1)', policy, false],
    ['//pay.example/a', policy, false],
    ['not a url', policy, false],
    ['https://pay.example/a', { hosts: [], allowLocalHttp: true }, false],
    ['http://localhost:3000/a', dev, true],
    ['http://localhost:3000/a', { ...dev, allowLocalHttp: false }, false],
    ['http://pay.example/a', dev, false],
  ])('%s -> %s', (value, rules, allowed) => {
    expect(safeActionUrl(value, rules) !== undefined).toBe(allowed);
  });

  it('keeps an address only while the attempt waits for the step', () => {
    const row = { status: 'pending', actionUrl: 'https://pay.example/a' };
    expect(relayAttempt(row, policy)).toEqual({ status: 'pending' });
    expect(relayAttempt('x', policy)).toBe('x');
  });
});
