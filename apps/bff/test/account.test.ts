import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ExportClient, IdentityAccountClient } from '../src/clients/account.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { EXPORT_PARTS, type ExportPart, type PartResult } from '../src/models/account.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { AccountService } from '../src/services/account.js';
import { AccountExportService } from '../src/services/accountExport.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const CLOCK = Date.parse('2026-11-24T10:00:00Z');
const CASE = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const PREP = '8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';

/** What each service answers by default; a test changes one entry. Marker values prove what reaches the file. */
const defaults = (): Record<ExportPart, UpstreamResponse> => ({
  identity: {
    status: 200,
    body: { account: { email: 'ana@example.test' }, mfa: { enrolled: false } },
  },
  filing: { status: 200, body: { cases: [{ id: CASE, answers: { Q1: 'answer-marker' } }] } },
  documents: {
    status: 200,
    body: { documents: [{ documentId: 'd1', downloadUrl: 'https://s3.test/d1?sig=1' }] },
  },
  submission: {
    status: 200,
    body: {
      preparations: [{ id: PREP, caseId: CASE, pdfPath: `/v1/preparations/${PREP}/form.pdf` }],
    },
  },
  notifications: {
    status: 200,
    body: { messages: [{ template: 'verify_email', status: 'sent' }] },
  },
});

class FakeExport implements ExportClient {
  by = defaults();
  tokens: string[] = [];
  calls: ExportPart[] = [];
  async fetchPart(part: ExportPart, token: string): Promise<PartResult> {
    this.calls.push(part);
    this.tokens.push(token);
    const r = this.by[part];
    return { part, status: r.status, body: r.body };
  }
}

class FakeIdentity implements IdentityAccountClient {
  calls: { op: string; args: unknown[] }[] = [];
  by: Record<string, UpstreamResponse | 'throw'> = {};
  private pick(op: string, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, args });
    const r = this.by[op];
    if (r === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(r ?? { status: 204, body: undefined });
  }
  sessions() {
    return this.pick('sessions');
  }
  revokeSession(_t: string, id: string) {
    return this.pick('revokeSession', id);
  }
  signOutEverywhere() {
    return this.pick('signOutEverywhere');
  }
  deleteAccount(_t: string, password: string) {
    return this.pick('deleteAccount', password);
  }
  signInMethods() {
    return this.pick('signInMethods');
  }
  startGoogleLink() {
    return this.pick('startGoogleLink');
  }
  unlinkGoogle() {
    return this.pick('unlinkGoogle');
  }
}

let app: FastifyInstance;
let exporter: FakeExport;
let identity: FakeIdentity;
let store: MemorySessionStore;
let lines: string[];
const config = loadConfig({ LOG_LEVEL: 'info' });
const cookie = `${sessionCookieName(config)}=sess-1`;
const headers = { cookie, 'x-csrf-token': CSRF };

beforeEach(async () => {
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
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
  exporter = new FakeExport();
  identity = new FakeIdentity();
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    account: {
      account: new AccountService(identity, config.IDENTITY_ISSUER),
      export: new AccountExportService(
        exporter,
        new MemoryRateLimiter(() => CLOCK),
        { limit: 3, windowSeconds: 3600 },
        () => CLOCK,
      ),
    },
    logStream,
    now: () => CLOCK,
  });
});

const exportRequest = () => app.inject({ method: 'GET', url: '/api/v1/account/export', headers });

describe('GET /api/v1/account/export', () => {
  it('needs a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/account/export' });
    expect(res.statusCode).toBe(401);
    expect(exporter.calls).toEqual([]);
  });

  it('asks all five services with the user own token and returns one json attachment', async () => {
    const res = await exportRequest();
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="taxfiller-export-2026-11-24.json"',
    );
    expect(res.headers['cache-control']).toBe('no-store');
    expect([...exporter.calls].sort()).toEqual([...EXPORT_PARTS].sort());
    expect(new Set(exporter.tokens)).toEqual(new Set(['access-session']));
    const file = res.json();
    expect(Object.keys(file)).toEqual([
      'exportVersion',
      'generatedAt',
      'userId',
      'identity',
      'filing',
      'documents',
      'submission',
      'notifications',
    ]);
    expect(file.generatedAt).toBe('2026-11-24T10:00:00.000Z');
    expect(file.userId).toBe('user-1');
    expect(file.filing.cases[0].answers.Q1).toBe('answer-marker');
    expect(file.documents.documents[0].downloadUrl).toBe('https://s3.test/d1?sig=1');
  });

  it('points the prepared return at the BFF PDF route, not at the service', async () => {
    const file = (await exportRequest()).json();
    const prep = file.submission.preparations[0];
    expect(prep.pdfLink).toBe(`/api/v1/cases/${CASE}/preparations/${PREP}/form.pdf`);
    expect(prep.pdfPath).toBeUndefined();
  });

  it('one service down: 502 naming the part, and no file at all', async () => {
    exporter.by.filing = { status: 503, body: undefined };
    const res = await exportRequest();
    expect(res.statusCode).toBe(502);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.headers['content-disposition']).toBeUndefined();
    const body = res.json();
    expect(body.code).toBe('export_incomplete');
    expect(body.parts).toEqual(['filing']);
    expect(JSON.stringify(body)).not.toContain('answer-marker');
  });

  it('several parts failing are all named, an unreachable service (status 0) too', async () => {
    exporter.by.documents = { status: 0, body: undefined };
    exporter.by.notifications = { status: 500, body: {} };
    const body = (await exportRequest()).json();
    expect(body.parts).toEqual(['documents', 'notifications']);
  });

  it('a part that answers 200 without a JSON object counts as failed', async () => {
    exporter.by.submission = { status: 200, body: undefined };
    const res = await exportRequest();
    expect(res.statusCode).toBe(502);
    expect(res.json().parts).toEqual(['submission']);
  });

  it('a delegated token is refused by the services and so by the BFF: 403, no file', async () => {
    exporter.by.identity = { status: 403, body: { code: 'owner_in_person_required' } };
    exporter.by.filing = { status: 403, body: { code: 'owner_in_person_required' } };
    const res = await exportRequest();
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('owner_in_person_required');
  });

  it('is limited to three a user and hour; the fourth is 429 with retry-after and calls nothing', async () => {
    for (let i = 0; i < 3; i += 1) expect((await exportRequest()).statusCode).toBe(200);
    const before = exporter.calls.length;
    const res = await exportRequest();
    expect(res.statusCode).toBe(429);
    expect(res.json().code).toBe('export_rate_limited');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(exporter.calls.length).toBe(before);
  });

  it('is audited with the user id and never logs what the file holds', async () => {
    await exportRequest();
    const log = lines.join('');
    expect(log).toContain('account data export requested');
    expect(log).toContain('user-1');
    for (const secret of ['answer-marker', 'ana@example.test', 'access-session', 'sig=1']) {
      expect(log).not.toContain(secret);
    }
  });
});

describe('sessions', () => {
  it('lists the own sessions from identity', async () => {
    identity.by.sessions = {
      status: 200,
      body: { sessions: [{ id: 's1', device: 'Chrome on Windows', current: true }] },
    };
    const res = await app.inject({ method: 'GET', url: '/api/v1/account/sessions', headers });
    expect(res.statusCode).toBe(200);
    expect(res.json().sessions[0].current).toBe(true);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('signs out one session and keeps the own BFF session', async () => {
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/account/sessions/s2', headers });
    expect(res.statusCode).toBe(204);
    expect(identity.calls).toEqual([{ op: 'revokeSession', args: ['s2'] }]);
    expect(await store.get('sess-1')).toBeDefined();
  });

  it('an unknown session id is 404 session_not_found', async () => {
    identity.by.revokeSession = { status: 404, body: { code: 'session_not_found' } };
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/account/sessions/zz', headers });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('session_not_found');
  });

  it('sign out everywhere ends the BFF session and clears the cookie', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/sessions/sign-out-everywhere',
      headers,
    });
    expect(res.statusCode).toBe(204);
    expect(await store.get('sess-1')).toBeUndefined();
    expect(String(res.headers['set-cookie'])).toContain(`${sessionCookieName(config)}=;`);
  });

  it('a failed sign out everywhere keeps the session', async () => {
    identity.by.signOutEverywhere = { status: 503, body: undefined };
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/sessions/sign-out-everywhere',
      headers,
    });
    expect(res.statusCode).toBe(502);
    expect(await store.get('sess-1')).toBeDefined();
  });

  it('a changing request needs the CSRF header', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/sessions/sign-out-everywhere',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(403);
    expect(identity.calls).toEqual([]);
  });
});

const METHODS = '/api/v1/account/sign-in-methods';
const GOOGLE = `${METHODS}/google`;
const TICKET_URL = 'http://localhost:8081/login/google/link?ticket=t-123';
const EXPIRES = '2026-11-24T10:10:00Z';

describe('sign-in methods', () => {
  it('lists the methods from identity with the user own token', async () => {
    identity.by.signInMethods = {
      status: 200,
      body: {
        methods: [
          { method: 'password', linkedAt: null },
          { method: 'google', linkedAt: '2026-11-20T08:00:00Z' },
        ],
        googleAvailable: true,
      },
    };
    const res = await app.inject({ method: 'GET', url: METHODS, headers });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json().methods[1].method).toBe('google');
    expect(identity.calls).toEqual([{ op: 'signInMethods', args: [] }]);
  });

  it('every route needs a session', async () => {
    for (const method of ['GET', 'POST', 'DELETE'] as const) {
      const url = method === 'GET' ? METHODS : GOOGLE;
      const res = await app.inject({ method, url });
      expect(res.statusCode).toBe(401);
    }
    expect(identity.calls).toEqual([]);
  });

  it('a 404 while Google sign-in is off keeps its status and code', async () => {
    identity.by.signInMethods = { status: 404, body: { code: 'user_not_found' } };
    const res = await app.inject({ method: 'GET', url: METHODS, headers });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('user_not_found');
  });

  it('an unreachable identity is 502 upstream_error', async () => {
    identity.by.signInMethods = 'throw';
    const res = await app.inject({ method: 'GET', url: METHODS, headers });
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe('upstream_error');
  });

  it('start link returns the ticket address when it is on the identity origin', async () => {
    identity.by.startGoogleLink = { status: 200, body: { url: TICKET_URL, expiresAt: EXPIRES } };
    const res = await app.inject({ method: 'POST', url: GOOGLE, headers });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ url: TICKET_URL, expiresAt: EXPIRES });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each([
    ['another host', 'https://evil.example/login/google/link?ticket=t'],
    ['a look-alike host', 'http://localhost:8081.evil.example/login/google/link?ticket=t'],
    [
      'credentials before the host',
      'http://localhost:8081@evil.example/login/google/link?ticket=t',
    ],
    ['another scheme', 'https://localhost:8081/login/google/link?ticket=t'],
    ['another path', 'http://localhost:8081/logout?ticket=t'],
    ['a javascript address', 'javascript:alert(1)'],
    ['no address', ''],
  ])('start link refuses %s: 502 and the address never reaches the browser', async (_n, url) => {
    identity.by.startGoogleLink = { status: 200, body: { url, expiresAt: EXPIRES } };
    const res = await app.inject({ method: 'POST', url: GOOGLE, headers });
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe('upstream_error');
    expect(res.body).not.toContain('evil');
  });

  it('start link refuses an answer without an address or expiry', async () => {
    identity.by.startGoogleLink = { status: 200, body: { expiresAt: EXPIRES } };
    expect((await app.inject({ method: 'POST', url: GOOGLE, headers })).statusCode).toBe(502);
    identity.by.startGoogleLink = { status: 200, body: { url: TICKET_URL } };
    expect((await app.inject({ method: 'POST', url: GOOGLE, headers })).statusCode).toBe(502);
  });

  it.each([
    [403, 'not_allowed_for_staff'],
    [409, 'already_linked'],
    [404, 'not_found'],
  ])('start link keeps identity refusal %i %s', async (status, code) => {
    identity.by.startGoogleLink = { status, body: { code } };
    const res = await app.inject({ method: 'POST', url: GOOGLE, headers });
    expect(res.statusCode).toBe(status);
    expect(res.json().code).toBe(code);
  });

  it('unlink answers 204', async () => {
    const res = await app.inject({ method: 'DELETE', url: GOOGLE, headers });
    expect(res.statusCode).toBe(204);
    expect(identity.calls).toEqual([{ op: 'unlinkGoogle', args: [] }]);
  });

  it.each([
    [404, 'not_linked'],
    [409, 'last_sign_in_method'],
  ])('unlink keeps identity refusal %i %s', async (status, code) => {
    identity.by.unlinkGoogle = { status, body: { code } };
    const res = await app.inject({ method: 'DELETE', url: GOOGLE, headers });
    expect(res.statusCode).toBe(status);
    expect(res.json().code).toBe(code);
  });

  it('changing requests need the CSRF header', async () => {
    for (const method of ['POST', 'DELETE'] as const) {
      const res = await app.inject({ method, url: GOOGLE, headers: { cookie } });
      expect(res.statusCode).toBe(403);
    }
    expect(identity.calls).toEqual([]);
  });
});

const del = (payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/api/v1/account/deletion', headers, payload });

describe('POST /api/v1/account/deletion', () => {
  it('passes the password to identity, ends the session and answers 202', async () => {
    identity.by.deleteAccount = {
      status: 202,
      body: { status: 'erasure_started', deletedAt: '2026-11-24T10:00:00Z' },
    };
    const res = await del({ password: 'correct horse battery' });
    expect(res.statusCode).toBe(202);
    expect(res.json().status).toBe('erasure_started');
    expect(identity.calls).toEqual([{ op: 'deleteAccount', args: ['correct horse battery'] }]);
    expect(await store.get('sess-1')).toBeUndefined();
  });

  it('a wrong password is 403 wrong_password and the session stays', async () => {
    identity.by.deleteAccount = { status: 403, body: { code: 'wrong_password' } };
    const res = await del({ password: 'nope' });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('wrong_password');
    expect(await store.get('sess-1')).toBeDefined();
  });

  it('too many wrong passwords is 429', async () => {
    identity.by.deleteAccount = { status: 429, body: { code: 'too_many_attempts' } };
    const res = await del({ password: 'nope' });
    expect(res.statusCode).toBe(429);
    expect(res.json().code).toBe('too_many_attempts');
  });

  it('refuses a body without a password and never logs the password', async () => {
    expect((await del({})).statusCode).toBe(400);
    expect((await del({ password: 'x', extra: 1 })).statusCode).toBe(400);
    identity.by.deleteAccount = { status: 403, body: { code: 'wrong_password' } };
    await del({ password: 'secret-password-marker' });
    expect(lines.join('')).not.toContain('secret-password-marker');
  });

  it('identity down is 502 and nothing is deleted locally', async () => {
    identity.by.deleteAccount = 'throw';
    const res = await del({ password: 'x' });
    expect(res.statusCode).toBe(502);
    expect(await store.get('sess-1')).toBeDefined();
  });
});
