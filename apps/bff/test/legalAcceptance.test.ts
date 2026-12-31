// V46: a firm sees and accepts the accountant terms and the data processing addendum. The BFF passes the versions the
// person was shown to identity-service, relays its refusal codes, and refuses a session that acts for a client.
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AccountantClient } from '../src/clients/accountants.js';
import type { IdentityDelegationClient } from '../src/clients/delegation.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { AccountantProfileService } from '../src/services/accountants.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { FirmAccountService } from '../src/services/firmAccount.js';
import { FirmScreenService } from '../src/services/firmScreens.js';
import { RecordProxy } from '../src/services/records.js';
import { type ActingContext, MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { OpenApiContract } from './contract/openapi.js';
import { CSRF, unusedDocs, unusedFiling } from './finishHarness.js';
import { FakeFirmUpstream, firmOidc, memberToken, START } from './firmHarness.js';

const bff = new OpenApiContract('bff.yaml');
const bffFirm = new OpenApiContract('bff-firm.yaml');
const config = loadConfig({ LOG_LEVEL: 'silent' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };

const TERMS = { document: 'accountant-terms', version: '2026-12' };
const DPA = 'data-processing-addendum';
const row = (document: string) => ({
  document,
  currentVersion: '2026-12',
  effectiveDate: null,
  appliesOn: null,
  material: true,
  changes: {},
  acceptedVersion: null,
  acceptedAt: null,
  acceptedBy: null,
  requiresAcceptance: true,
});
const MISSING = { requiresAcceptance: true, documents: [row(TERMS.document), row(DPA)] };

const ACTING: ActingContext = {
  grantId: '6b0c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  clientUserId: '7f6c1b0e-6b0e-4f0e-9a52-0c1c2d3e4f50',
  accessToken: 'acting-token-marker',
  expiresAt: START + 300_000,
  grantExpiresAt: null,
  scopes: ['case:read'],
  taxYears: [2025],
};
const problem = (status: number, refusal: string) => ({
  status,
  body: { type: 'about:blank', title: 'Refused', status, code: refusal },
});
const noDelegationCalls = new Proxy({} as IdentityDelegationClient, {
  get: () => () => Promise.reject(new Error('delegation identity is not called here')),
});

class FakeAccountants {
  calls: { op: string; token: string; body?: unknown }[] = [];
  next: UpstreamResponse = { status: 200, body: { status: 'pending' } };
  private record(op: string, token: string, body?: unknown) {
    this.calls.push({ op, token, ...(body === undefined ? {} : { body }) });
    return Promise.resolve(this.next);
  }
  submitProfile = (token: string, body: unknown) => this.record('submit', token, body);
  upgradeTier = (token: string, body: unknown) => this.record('upgrade', token, body);
  myAcceptances = (token: string) => this.record('acceptances', token);
  accept = (token: string, body: unknown) => this.record('accept', token, body);
}

let app: FastifyInstance;
let store: MemorySessionStore;
let upstream: FakeFirmUpstream;
let accountants: FakeAccountants;

beforeEach(async () => {
  upstream = new FakeFirmUpstream();
  accountants = new FakeAccountants();
  store = new MemorySessionStore(() => START);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['ACCOUNTANT'],
      accessToken: memberToken,
      refreshToken: 'r',
      accessExpiresAt: START + 600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  app = await buildApp({
    config,
    store,
    oidc: firmOidc,
    filing: unusedFiling,
    documents: unusedDocs,
    accountantProfile: new AccountantProfileService(accountants as unknown as AccountantClient),
    firm: {
      records: new RecordProxy(upstream),
      screens: new FirmScreenService(upstream, { timeoutMs: 1000, log: () => undefined }),
      account: new FirmAccountService(upstream, 1000),
    },
    delegation: {
      delegations: new DelegationService(noDelegationCalls),
      acting: new ActingService(noDelegationCalls, store, { idleSeconds: 1800, now: () => START }),
    },
    now: () => START,
  });
});

afterEach(async () => {
  await app.close();
});

const inject = async (method: 'GET' | 'POST', url: string, payload?: object) =>
  await app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
const code = (res: { json: () => unknown }) => (res.json() as { code: string }).code;

describe('the firm acceptances', () => {
  const path = '/api/firm/v1/firm/acceptances';

  it('need a session and, to accept, the CSRF token', async () => {
    const none = await app.inject({ method: 'GET', url: path });
    expect(none.statusCode).toBe(401);
    const forged = await app.inject({
      method: 'POST',
      url: path,
      headers: { cookie: headers.cookie },
      payload: { acceptances: [TERMS] },
    });
    expect(code(forged)).toBe('csrf_token_invalid');
    expect(upstream.seen).toEqual([]);
  });

  it('are read and given with the member own token', async () => {
    upstream.answers['identity GET /v1/firms/current/acceptances'] = {
      status: 200,
      body: MISSING,
    };
    upstream.answers['identity POST /v1/firms/current/acceptances'] = {
      status: 200,
      body: MISSING,
    };
    const read = await inject('GET', path);
    expect(read.statusCode).toBe(200);
    bffFirm.check('get', path, read);
    const given = await inject('POST', path, { acceptances: [TERMS] });
    expect(given.statusCode).toBe(200);
    expect(upstream.seen.map((s) => [s.call.method, s.token, s.call.body])).toEqual([
      ['GET', memberToken, undefined],
      ['POST', memberToken, { acceptances: [TERMS] }],
    ]);
  });

  it('relays who may not accept and the outdated version', async () => {
    for (const [status, refusal] of [
      [403, 'partner_only'],
      [409, 'outdated_version'],
    ] as const) {
      upstream.answers['identity POST /v1/firms/current/acceptances'] = problem(status, refusal);
      const res = await inject('POST', path, { acceptances: [TERMS] });
      expect(res.statusCode).toBe(status);
      expect(code(res)).toBe(refusal);
    }
  });

  it('refuses an empty list', async () => {
    const res = await inject('POST', path, { acceptances: [] });
    expect(res.statusCode).toBe(400);
    expect(upstream.seen).toEqual([]);
  });
});

describe('the individual accountant', () => {
  const submission = { displayName: 'Проба', registrationNumber: null, acceptances: [TERMS] };

  it('sends the terms with the profile submission and the tier upgrade', async () => {
    await inject('POST', '/api/v1/accountant/profile', submission);
    await inject('POST', '/api/v1/me/tier/upgrade', submission);
    expect(accountants.calls.map((c) => c.body)).toEqual([submission, submission]);
  });

  it('reads and accepts on its own routes and relays the codes', async () => {
    accountants.next = { status: 200, body: { requiresAcceptance: true, documents: [] } };
    const read = await inject('GET', '/api/v1/accountant/profile/acceptances');
    expect(read.statusCode).toBe(200);
    bff.check('get', '/api/v1/accountant/profile/acceptances', read);
    accountants.next = { status: 409, body: { code: 'outdated_version' } };
    const res = await inject('POST', '/api/v1/accountant/profile/acceptances', {
      acceptances: [TERMS],
    });
    expect(res.statusCode).toBe(409);
    expect(code(res)).toBe('outdated_version');
  });
});

describe('while the session acts for a client', () => {
  it('still reads the accountant profile while acting', async () => {
    await store.setActing('sess-1', ACTING, 1800);
    const res = await inject('GET', '/api/v1/accountant/profile');
    expect(res.statusCode).not.toBe(403);
  });

  it('refuses every contract route before identity is asked', async () => {
    await store.setActing('sess-1', ACTING, 1800);
    const acceptances = { acceptances: [TERMS] };
    for (const res of [
      await inject('GET', '/api/firm/v1/firm/acceptances'),
      await inject('POST', '/api/firm/v1/firm/acceptances', acceptances),
      await inject('GET', '/api/v1/accountant/profile/acceptances'),
      await inject('POST', '/api/v1/accountant/profile/acceptances', acceptances),
      await inject('POST', '/api/v1/accountant/profile', { displayName: 'Проба' }),
      await inject('POST', '/api/v1/me/tier/upgrade', { displayName: 'Проба' }),
    ]) {
      expect(res.statusCode).toBe(403);
      expect(code(res)).toBe('owner_in_person_required');
    }
    expect(upstream.seen).toEqual([]);
    expect(accountants.calls).toEqual([]);
  });
});
