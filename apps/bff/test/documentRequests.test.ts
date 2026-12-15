import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { IdentityDelegationClient } from '../src/clients/delegation.js';
import type { DocumentRequestClient } from '../src/clients/documentRequests.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { DocumentRequestService } from '../src/services/documentRequests.js';
import { MemorySessionStore } from '../src/session.js';
import { CASE, CSRF, Recorder, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const START = Date.parse('2026-12-01T10:00:00Z');
const GRANT = '6b0c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const CLIENT = '0f8fad5b-d9cb-469f-a165-70867728950e';
const REQUEST = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const ITEM = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';
const base = `/api/v1/cases/${CASE}/document-requests`;

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const actingJwt = [
  b64({ alg: 'RS256' }),
  b64({
    sub: CLIENT,
    act: { sub: 'user-1' },
    scope: ['case:read', 'filing:prepare'],
    tax_years: [2026],
    delegation_id: GRANT,
    grant_exp: Date.parse('2027-03-01T00:00:00Z') / 1000,
  }),
  'signature',
].join('.');

/** identity-service as far as opening a client goes: the token exchange. */
const identity = {
  exchange: async () => ({
    status: 200,
    body: { access_token: actingJwt, token_type: 'Bearer', expires_in: 300 },
  }),
} as unknown as IdentityDelegationClient;

class FakeRequests extends Recorder implements DocumentRequestClient {
  list(token: string, caseId: string) {
    return this.pick('list', token, caseId);
  }
  create(token: string, caseId: string, body: unknown) {
    return this.pick('create', token, caseId, body);
  }
  dismiss(
    token: string,
    item: { caseId: string; requestId: string; itemId: string },
    body: unknown,
  ) {
    return this.pick('dismiss', token, item, body);
  }
  cancel(token: string, caseId: string, requestId: string) {
    return this.pick('cancel', token, caseId, requestId);
  }
}

const requestBody = (over: Record<string, unknown> = {}) => ({
  id: REQUEST,
  caseId: CASE,
  requestedBy: 'user-1',
  status: 'open',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  items: [
    {
      id: ITEM,
      docType: 'sb_45_1',
      note: 'Second employer',
      status: 'requested',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  ],
  ...over,
});

const config = loadConfig({ LOG_LEVEL: 'info' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
let app: FastifyInstance;
let filing: FakeRequests;
let lines: string[];

beforeEach(async () => {
  lines = [];
  const store = new MemorySessionStore(() => START);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER', 'ACCOUNTANT'],
      accessToken: 'access-own',
      refreshToken: 'r',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  filing = new FakeRequests();
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    delegation: {
      delegations: new DelegationService(identity),
      acting: new ActingService(identity, store, { idleSeconds: 1800, now: () => START }),
    },
    documentRequests: new DocumentRequestService(filing),
    logStream: new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    }),
    now: () => START,
  });
});

const post = (url: string, payload?: object) =>
  app.inject({ method: 'POST', url, headers, ...(payload ? { payload } : {}) });
const tokenOf = (op: string) => filing.callOf(op)?.args[0];

describe('document requests (N12)', () => {
  it('the accountant asks in an acting session: the call carries the delegated token', async () => {
    expect((await post(`/api/v1/clients/${GRANT}/session`)).statusCode).toBe(200);
    filing.by.create = { status: 201, body: requestBody() };
    const items = [{ docType: 'sb_45_1', note: 'Second employer' }, { docType: 'donation' }];
    const res = await post(base, { items });
    expect(res.statusCode).toBe(201);
    expect(res.json().items[0].docType).toBe('sb_45_1');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(filing.callOf('create')?.args).toEqual([actingJwt, CASE, { items }]);
    expect(lines.join('')).not.toContain('Second employer');
  });

  it('the client lists and dismisses in their own session', async () => {
    filing.by.list = { status: 200, body: { requests: [requestBody()] } };
    const list = await app.inject({ method: 'GET', url: base, headers });
    expect(list.statusCode).toBe(200);
    expect(list.json().requests).toHaveLength(1);
    expect(tokenOf('list')).toBe('access-own');

    filing.by.dismiss = { status: 200, body: requestBody({ status: 'complete' }) };
    const dismissed = await post(`${base}/${REQUEST}/items/${ITEM}/dismiss`, {
      reason: 'dont_have',
    });
    expect(dismissed.statusCode).toBe(200);
    expect(filing.callOf('dismiss')?.args).toEqual([
      'access-own',
      { caseId: CASE, requestId: REQUEST, itemId: ITEM },
      { reason: 'dont_have' },
    ]);
  });

  it('cancels, and relays the refusals filing-service gives', async () => {
    filing.by.cancel = { status: 403, body: { code: 'not_requester' } };
    const refused = await post(`${base}/${REQUEST}/cancel`);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('not_requester');
    expect(filing.callOf('cancel')?.args).toEqual(['access-own', CASE, REQUEST]);

    filing.by.create = { status: 403, body: { code: 'delegate_required' } };
    expect((await post(base, { items: [{ docType: 'other' }] })).json().code).toBe(
      'delegate_required',
    );
    filing.by.list = 'throw';
    expect((await app.inject({ method: 'GET', url: base, headers })).statusCode).toBe(502);
  });

  it('refuses a bad body, a bad id or no session without calling filing-service', async () => {
    expect((await post(base, { items: [] })).statusCode).toBe(400);
    expect((await post(base, { items: [{ docType: 'Bad Kind' }] })).statusCode).toBe(400);
    expect(
      (await post(base, { items: [{ docType: 'other', note: 'x'.repeat(201) }] })).statusCode,
    ).toBe(400);
    expect((await post(base, { items: [{ docType: 'other', extra: 1 }] })).statusCode).toBe(400);
    expect(
      (await post(`${base}/${REQUEST}/items/${ITEM}/dismiss`, { reason: 'lost it' })).statusCode,
    ).toBe(400);
    expect((await post(`${base}/not-a-uuid/cancel`)).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/cases/x/document-requests', headers }))
        .statusCode,
    ).toBe(404);
    const anonymous = await app.inject({ method: 'GET', url: base });
    expect(anonymous.statusCode).toBe(401);
    expect(filing.calls).toEqual([]);
  });
});
