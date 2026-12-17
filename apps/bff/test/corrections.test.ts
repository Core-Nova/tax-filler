import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { CorrectionsClient } from '../src/clients/corrections.js';
import type { IdentityDelegationClient } from '../src/clients/delegation.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { CorrectionService } from '../src/services/corrections.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { latestCase } from '../src/services/home.js';
import { MemorySessionStore } from '../src/session.js';
import {
  CASE,
  CSRF,
  OTHER_CASE,
  Recorder,
  caseBody,
  oidc,
  unusedDocs,
  unusedFiling,
} from './finishHarness.js';

const START = Date.parse('2026-12-01T10:00:00Z');
const GRANT = '6b0c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const CLIENT = '0f8fad5b-d9cb-469f-a165-70867728950e';
const base = `/api/v1/cases/${CASE}`;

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

const identity = {
  exchange: async () => ({
    status: 200,
    body: { access_token: actingJwt, token_type: 'Bearer', expires_in: 300 },
  }),
} as unknown as IdentityDelegationClient;

class FakeCorrections extends Recorder implements CorrectionsClient {
  start(token: string, caseId: string) {
    return this.pick('start', token, caseId);
  }
  state(token: string, caseId: string) {
    return this.pick('state', token, caseId);
  }
}

const correction = caseBody({
  id: OTHER_CASE,
  version: 1,
  kind: 'corrective',
  originalCaseId: CASE,
  originalVersion: 7,
});

const state = {
  caseId: CASE,
  kind: 'original',
  originalCaseId: null,
  originalVersion: null,
  openCorrectionId: null,
  canStart: true,
  blockedBy: null,
  phase: 'one_correction',
  noticeRequired: true,
  window: {
    filingDeadline: '2027-04-30',
    correctionLimit: '2027-09-30',
    legalRef: 'ЗДДФЛ чл. 53, ал. 2',
    verify: true,
  },
};

const config = loadConfig({ LOG_LEVEL: 'info' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
let app: FastifyInstance;
let filing: FakeCorrections;

beforeEach(async () => {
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
  filing = new FakeCorrections();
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
    corrections: new CorrectionService(filing),
    logStream: new Writable({ write: (_c, _e, done) => done() }),
    now: () => START,
  });
});

const get = (url: string) => app.inject({ method: 'GET', url, headers });
const post = (url: string) => app.inject({ method: 'POST', url, headers });

describe('corrective returns (PV20)', () => {
  it('starts a correction with the own token and answers the new corrective case', async () => {
    filing.by.start = { status: 201, body: correction };
    const res = await post(`${base}/corrections`);
    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({
      id: OTHER_CASE,
      taxYear: 2026,
      currency: 'EUR',
      status: 'in_progress',
      version: 1,
      kind: 'corrective',
      originalCaseId: CASE,
      originalVersion: 7,
    });
    expect(filing.callOf('start')?.args).toEqual(['access-own', CASE]);
  });

  it('starts a correction in an acting session with the delegated token', async () => {
    expect((await post(`/api/v1/clients/${GRANT}/session`)).statusCode).toBe(200);
    filing.by.start = { status: 201, body: correction };
    expect((await post(`${base}/corrections`)).statusCode).toBe(201);
    expect(filing.callOf('start')?.args).toEqual([actingJwt, CASE]);
  });

  it('relays the correction state, never cached', async () => {
    filing.by.state = { status: 200, body: state };
    const res = await get(`${base}/correction`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual(state);
    expect(filing.callOf('state')?.args).toEqual(['access-own', CASE]);
  });

  it('relays the refusals filing-service gives', async () => {
    for (const code of ['case_not_filed', 'correction_already_open', 'not_latest_return']) {
      filing.by.start = { status: 409, body: { code } };
      const res = await post(`${base}/corrections`);
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe(code);
    }
    filing.by.start = { status: 403, body: { code: 'permission_missing' } };
    expect((await post(`${base}/corrections`)).statusCode).toBe(403);
    filing.by.state = 'throw';
    expect((await get(`${base}/correction`)).statusCode).toBe(502);
    filing.by.start = { status: 201, body: { unexpected: true } };
    expect((await post(`${base}/corrections`)).statusCode).toBe(502);
  });

  it('refuses a bad id or no session without calling filing-service', async () => {
    expect((await post('/api/v1/cases/x/corrections')).statusCode).toBe(404);
    expect((await get('/api/v1/cases/x/correction')).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${base}/correction` })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: `${base}/corrections` })).statusCode).not.toBe(
      201,
    );
    expect(filing.calls).toEqual([]);
  });
});

describe('the home case of a year with corrections (PV20)', () => {
  const filed = caseBody({ status: 'filed' });
  it('is the newest correction of the latest year, never an abandoned one', () => {
    expect(latestCase([correction, filed])?.id).toBe(OTHER_CASE);
    const abandoned = { ...correction, status: 'abandoned' };
    expect(latestCase([abandoned, filed])?.id).toBe(CASE);
    expect(latestCase([filed])?.status).toBe('filed');
  });
});
