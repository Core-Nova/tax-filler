import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { CaseHistoryClient } from '../src/clients/caseHistory.js';
import type { IdentityDelegationClient } from '../src/clients/delegation.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { CaseHistoryService } from '../src/services/caseHistory.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { MemorySessionStore } from '../src/session.js';
import { CASE, CSRF, Recorder, caseBody, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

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
    scope: ['case:read', 'case:write'],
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

class FakeHistory extends Recorder implements CaseHistoryClient {
  history(token: string, caseId: string) {
    return this.pick('history', token, caseId);
  }
  compare(token: string, caseId: string, from: number, to: number) {
    return this.pick('compare', token, caseId, from, to);
  }
  restore(token: string, caseId: string, body: { version: number }, ifMatch?: string) {
    return this.pick('restore', token, caseId, body, ifMatch);
  }
}

const timeline = {
  caseVersion: 2,
  complete: true,
  entries: [
    {
      seq: 1,
      kind: 'answer_set',
      at: '2026-12-01T09:00:00Z',
      caseVersion: 1,
      subject: 'Q1',
      actorRole: 'owner',
    },
    {
      seq: 2,
      kind: 'answer_set',
      at: '2026-12-01T09:05:00Z',
      caseVersion: 2,
      subject: 'Q1',
      actorRole: 'delegate',
    },
  ],
};

const comparison = {
  from: 1,
  to: 2,
  complete: true,
  answers: [{ key: 'Q1', change: 'changed', before: 'Secret-before', after: 'Secret-after' }],
  formRows: [{ code: 'main.IV.result', change: 'changed', before: '10.00', after: '12.00' }],
  versionsWithoutComputation: [],
};

const config = loadConfig({ LOG_LEVEL: 'info' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
let app: FastifyInstance;
let filing: FakeHistory;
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
  filing = new FakeHistory();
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
    caseHistory: new CaseHistoryService(filing),
    logStream: new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    }),
    now: () => START,
  });
});

const get = (url: string) => app.inject({ method: 'GET', url, headers });
const post = (url: string, payload?: object, extra: Record<string, string> = {}) =>
  app.inject({
    method: 'POST',
    url,
    headers: { ...headers, ...extra },
    ...(payload ? { payload } : {}),
  });

describe('case history, compare and restore (PV19)', () => {
  it('relays the timeline with the own token, never cached', async () => {
    filing.by.history = { status: 200, body: timeline };
    const res = await get(`${base}/history`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json().entries.map((e: { actorRole: string }) => e.actorRole)).toEqual([
      'owner',
      'delegate',
    ]);
    expect(filing.callOf('history')?.args).toEqual(['access-own', CASE]);
  });

  it('compares two versions with numbers, and logs no answer or amount', async () => {
    filing.by.compare = { status: 200, body: comparison };
    const res = await get(`${base}/versions/1/compare/2`);
    expect(res.statusCode).toBe(200);
    expect(res.json().answers[0].after).toBe('Secret-after');
    expect(filing.callOf('compare')?.args).toEqual(['access-own', CASE, 1, 2]);
    expect(lines.join('')).not.toContain('Secret-');
    expect(lines.join('')).not.toContain('12.00');
  });

  it('restores in an acting session with the delegated token and passes If-Match on', async () => {
    expect((await post(`/api/v1/clients/${GRANT}/session`)).statusCode).toBe(200);
    filing.by.restore = {
      status: 200,
      body: { case: caseBody({ version: 3 }), fromVersion: 1, changed: 1 },
    };
    const res = await post(`${base}/restore`, { version: 1 }, { 'if-match': '"2"' });
    expect(res.statusCode).toBe(200);
    expect(res.json().case.version).toBe(3);
    expect(filing.callOf('restore')?.args).toEqual([actingJwt, CASE, { version: 1 }, '"2"']);
  });

  it('relays the refusals filing-service gives', async () => {
    filing.by.restore = { status: 409, body: { code: 'nothing_to_restore' } };
    const same = await post(`${base}/restore`, { version: 0 });
    expect(same.statusCode).toBe(409);
    expect(same.json().code).toBe('nothing_to_restore');
    filing.by.restore = { status: 403, body: { code: 'case_locked' } };
    expect((await post(`${base}/restore`, { version: 0 })).json().code).toBe('case_locked');
    filing.by.compare = { status: 404, body: { code: 'version_not_found' } };
    expect((await get(`${base}/versions/0/compare/9`)).json().code).toBe('version_not_found');
    filing.by.history = 'throw';
    expect((await get(`${base}/history`)).statusCode).toBe(502);
  });

  it('refuses a bad body, a bad version, a bad id or no session without calling filing-service', async () => {
    expect((await post(`${base}/restore`, {})).statusCode).toBe(400);
    expect((await post(`${base}/restore`, { version: -1 })).statusCode).toBe(400);
    expect((await post(`${base}/restore`, { version: 1.5 })).statusCode).toBe(400);
    expect((await post(`${base}/restore`, { version: 1, extra: true })).statusCode).toBe(400);
    expect((await get(`${base}/versions/a/compare/2`)).statusCode).toBe(404);
    expect((await get(`${base}/versions/-1/compare/2`)).statusCode).toBe(404);
    expect((await get('/api/v1/cases/x/history')).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${base}/history` })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'POST', url: `${base}/restore`, payload: { version: 1 } }))
        .statusCode,
    ).not.toBe(200);
    expect(filing.calls).toEqual([]);
  });
});
