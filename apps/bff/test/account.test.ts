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
  support: {
    status: 200,
    body: { requests: [{ id: 'r1', message: 'help-marker', status: 'open' }] },
  },
  billing: {
    status: 200,
    body: { planPurchases: [{ id: 'pp1', plan: 'plan-marker' }] },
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
  signOutOthers() {
    return this.pick('signOutOthers');
  }
  reauthenticateWithPassword(_t: string, password: string) {
    return this.pick('reauthenticateWithPassword', password);
  }
  changePassword(_t: string, newPassword: string) {
    return this.pick('changePassword', newPassword);
  }
  requestEmailChange(_t: string, email: string) {
    return this.pick('requestEmailChange', email);
  }
  confirmEmailChange(_t: string, linkToken: string) {
    return this.pick('confirmEmailChange', linkToken);
  }
  me() {
    return this.pick('me');
  }
  phone() {
    return this.pick('phone');
  }
  setPhone(_t: string, number: string) {
    return this.pick('setPhone', number);
  }
  resendPhoneCode() {
    return this.pick('resendPhoneCode');
  }
  confirmPhone(_t: string, code: string) {
    return this.pick('confirmPhone', code);
  }
  removePhone() {
    return this.pick('removePhone');
  }
  deleteAccount(_t: string, password: string | undefined) {
    return this.pick('deleteAccount', password);
  }
  startReauthentication(_t: string, back?: unknown) {
    return back === undefined
      ? this.pick('startReauthentication')
      : this.pick('startReauthentication', back);
  }
  signInMethods() {
    return this.pick('signInMethods');
  }
  startGoogleLink(_t: string, back?: unknown) {
    return back === undefined ? this.pick('startGoogleLink') : this.pick('startGoogleLink', back);
  }
  unlinkGoogle() {
    return this.pick('unlinkGoogle');
  }
  consents() {
    return this.pick('consents');
  }
  decideConsent(_t: string, decision: unknown) {
    return this.pick('decideConsent', decision);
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

  it('asks every service with the user own token and returns one json attachment', async () => {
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
      'support',
      'billing',
    ]);
    expect(file.generatedAt).toBe('2026-11-24T10:00:00.000Z');
    expect(file.userId).toBe('user-1');
    expect(file.filing.cases[0].answers.Q1).toBe('answer-marker');
    expect(file.documents.documents[0].downloadUrl).toBe('https://s3.test/d1?sig=1');
  });
});

describe('the export parts of V49', () => {
  it('passes the newer fields of filing, identity and support on unchanged (V49)', async () => {
    const identityBody = {
      account: { id: 'user-1' },
      linkedAccounts: [{ provider: 'google', subject: 'sub-1', linkedAt: '2026-11-01T10:00:00Z' }],
      accountantProfile: null,
      accessGiven: [{ grantee: 'firm', status: 'ended' }],
      acceptances: [{ document: 'accountant_terms', version: '1.0' }],
    };
    const filingBody = {
      cases: [
        {
          id: CASE,
          kind: 'corrective',
          originalCaseId: PREP,
          originalVersion: 3,
          history: [{ seq: 1, kind: 'answer', actorRole: 'owner', before: null, after: 'x' }],
          documentRequests: [{ id: 'req-1', note: 'note-marker' }],
          somethingNewer: { kept: true },
        },
      ],
    };
    exporter.by.identity = { status: 200, body: identityBody };
    exporter.by.filing = { status: 200, body: filingBody };
    const file = (await exportRequest()).json<Record<string, unknown>>();
    expect(file.identity).toEqual(identityBody);
    expect(file.filing).toEqual(filingBody);
    expect(file.support).toEqual(defaults().support.body);
    expect(file.billing).toEqual(defaults().billing.body);
  });

  it('says in a header when the documents part is short, and only then', async () => {
    expect((await exportRequest()).headers['x-export-short']).toBeUndefined();
    exporter.by.documents = { status: 200, body: { documents: [], complete: false } };
    const res = await exportRequest();
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-export-short']).toBe('true');
  });

  it.each(['support', 'billing'] as const)('%s down: 502 naming it, and no file', async (part) => {
    exporter.by[part] = { status: 503, body: undefined };
    const res = await exportRequest();
    expect(res.statusCode).toBe(502);
    expect(res.json<{ parts: string[] }>().parts).toEqual([part]);
  });
});

describe('GET /api/v1/account/export: the file', () => {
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
    for (const secret of [
      'answer-marker',
      'help-marker',
      'ana@example.test',
      'access-session',
      'sig=1',
    ]) {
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

  it('start link from the phone passes its way back on to identity', async () => {
    identity.by.startGoogleLink = { status: 200, body: { url: TICKET_URL, expiresAt: EXPIRES } };
    const back = { returnTo: 'taxfiller://auth/callback', state: 'Abcdefghijklmnopqrstuvwx_-12' };
    const res = await app.inject({ method: 'POST', url: GOOGLE, headers, payload: back });
    expect(res.statusCode).toBe(200);
    expect(identity.calls).toEqual([{ op: 'startGoogleLink', args: [back] }]);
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

  it('passes a body without a password on as none: identity decides whether a Google proof stands in', async () => {
    identity.by.deleteAccount = { status: 403, body: { code: 'reauthentication_required' } };
    const res = await del({});
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('reauthentication_required');
    expect(identity.calls).toEqual([{ op: 'deleteAccount', args: [undefined] }]);
    expect(await store.get('sess-1')).toBeDefined();

    identity.by.deleteAccount = {
      status: 202,
      body: { status: 'erasure_started', deletedAt: '2026-11-24T10:00:00Z' },
    };
    expect((await del({})).statusCode).toBe(202);
    expect(await store.get('sess-1')).toBeUndefined();
  });

  it('refuses a malformed body and never logs the password', async () => {
    expect((await del({ password: '' })).statusCode).toBe(400);
    expect((await del({ password: 'x'.repeat(129) })).statusCode).toBe(400);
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

const REAUTH = '/api/v1/account/deletion/reauthentication';
const CONFIRM_URL = 'http://localhost:8081/login/google/confirm?ticket=t-123';

describe('POST /api/v1/account/deletion/reauthentication', () => {
  it('returns the confirmation address when it is on the identity origin, with the session token', async () => {
    identity.by.startReauthentication = {
      status: 200,
      body: { url: CONFIRM_URL, expiresAt: '2026-11-24T10:10:00Z' },
    };
    const res = await app.inject({ method: 'POST', url: REAUTH, headers });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ url: CONFIRM_URL, expiresAt: '2026-11-24T10:10:00Z' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(identity.calls).toEqual([{ op: 'startReauthentication', args: [] }]);
  });

  it.each([
    ['another host', 'https://evil.example/login/google/confirm?ticket=t'],
    ['the link page instead', 'http://localhost:8081/login/google/link?ticket=t'],
    ['credentials before the host', 'http://localhost:8081@evil.example/login/google/confirm'],
    ['no address', ''],
  ])('refuses %s: 502 and the address never reaches the browser', async (_n, url) => {
    identity.by.startReauthentication = {
      status: 200,
      body: { url, expiresAt: '2026-11-24T10:10:00Z' },
    };
    const res = await app.inject({ method: 'POST', url: REAUTH, headers });
    expect(res.statusCode).toBe(502);
    expect(res.json().code).toBe('upstream_error');
    expect(res.body).not.toContain('ticket');
  });

  it.each([
    [409, 'password_set'],
    [409, 'not_linked'],
    [409, 'session_required'],
    [403, 'owner_in_person_required'],
    [404, 'not_found'],
  ])('keeps identity refusal %i %s', async (status, code) => {
    identity.by.startReauthentication = { status, body: { code } };
    const res = await app.inject({ method: 'POST', url: REAUTH, headers });
    expect(res.statusCode).toBe(status);
    expect(res.json().code).toBe(code);
  });

  it("passes the phone app's way back on to identity, which checks the address", async () => {
    identity.by.startReauthentication = {
      status: 200,
      body: { url: `${CONFIRM_URL}&return_to=taxfiller://auth/callback&state=s`, expiresAt: 'x' },
    };
    const back = { returnTo: 'taxfiller://auth/callback', state: 'Abcdefghijklmnopqrstuvwx_-12' };
    const res = await app.inject({ method: 'POST', url: REAUTH, headers, payload: back });
    expect(res.statusCode).toBe(200);
    expect(identity.calls).toEqual([{ op: 'startReauthentication', args: [back] }]);
  });

  it("keeps identity's invalid_return_to", async () => {
    identity.by.startReauthentication = { status: 400, body: { code: 'invalid_return_to' } };
    const back = { returnTo: 'taxfiller://elsewhere', state: 'Abcdefghijklmnopqrstuvwx_-12' };
    const res = await app.inject({ method: 'POST', url: REAUTH, headers, payload: back });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ code: string }>().code).toBe('invalid_return_to');
  });

  it.each([
    ['a short state', { returnTo: 'taxfiller://auth/callback', state: 'short' }],
    ['no state', { returnTo: 'taxfiller://auth/callback' }],
    [
      'an extra field',
      { returnTo: 'taxfiller://auth/callback', state: 'Abcdefghijklmnopqrstuvwx', x: 1 },
    ],
    [
      'a token in the state',
      { returnTo: 'taxfiller://auth/callback', state: 'a.b.c-looks-like-a-jwt-token' },
    ],
  ])('refuses %s before identity is asked', async (_n, payload) => {
    const res = await app.inject({ method: 'POST', url: REAUTH, headers, payload });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ code: string }>().code).toBe('validation_failed');
    expect(identity.calls).toEqual([]);
  });

  it('needs a session and the CSRF header', async () => {
    expect((await app.inject({ method: 'POST', url: REAUTH })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'POST', url: REAUTH, headers: { cookie } })).statusCode,
    ).toBe(403);
    expect(identity.calls).toEqual([]);
  });
});

/** Another BFF session of a person (another device), as the callback stores it. */
async function otherSession(id: string, userId: string, sid?: string) {
  await store.set(
    {
      id,
      userId,
      roles: ['TAX_USER'],
      accessToken: `access-${id}`,
      refreshToken: 'r',
      accessExpiresAt: CLOCK + 600_000,
      csrfToken: `csrf-${id}`,
      createdAt: CLOCK,
      lastSeenAt: CLOCK,
      ...(sid ? { sid } : {}),
    },
    1800,
  );
}

describe('P09: ending sessions ends the BFF sessions of those devices at once', () => {
  it('sign out everywhere ends every BFF session of the person, and no one else', async () => {
    await otherSession('phone', 'user-1', 'sid-phone');
    await otherSession('laptop', 'user-1');
    await otherSession('stranger', 'user-2');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/sessions/sign-out-everywhere',
      headers,
    });
    expect(res.statusCode).toBe(204);
    for (const id of ['sess-1', 'phone', 'laptop']) expect(await store.get(id)).toBeUndefined();
    expect(await store.get('stranger')).toBeDefined();
  });

  it('a refused sign out everywhere ends nothing', async () => {
    await otherSession('phone', 'user-1');
    identity.by.signOutEverywhere = { status: 403, body: { code: 'owner_in_person_required' } };
    await app.inject({
      method: 'POST',
      url: '/api/v1/account/sessions/sign-out-everywhere',
      headers,
    });
    expect(await store.get('phone')).toBeDefined();
    expect(await store.get('sess-1')).toBeDefined();
  });

  it('signing out one device ends the BFF session of that identity session only', async () => {
    await otherSession('phone', 'user-1', 'sid-phone');
    await otherSession('tablet', 'user-1', 'sid-tablet');
    await otherSession('stranger', 'user-2', 'sid-phone');
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/v1/account/sessions/sid-phone',
      headers,
    });
    expect(res.statusCode).toBe(204);
    expect(await store.get('phone')).toBeUndefined();
    expect(await store.get('tablet')).toBeDefined();
    expect(await store.get('stranger')).toBeDefined();
    expect(await store.get('sess-1')).toBeDefined();
  });

  it('account deletion ends every BFF session of the person', async () => {
    await otherSession('phone', 'user-1', 'sid-phone');
    identity.by.deleteAccount = {
      status: 202,
      body: { status: 'erasure_started', deletedAt: '2026-11-24T10:00:00Z' },
    };
    expect((await del({ password: 'x' })).statusCode).toBe(202);
    expect(await store.get('phone')).toBeUndefined();
    expect(await store.get('sess-1')).toBeUndefined();
  });

  it('sign-out ends identity session too (its sid, tried twice), and the BFF session even when identity is down', async () => {
    await otherSession('mine', 'user-1', 'sid-mine');
    const mine = { cookie: `${sessionCookieName(config)}=mine`, 'x-csrf-token': 'csrf-mine' };
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: mine });
    expect(res.statusCode).toBe(204);
    expect(identity.calls).toEqual([{ op: 'revokeSession', args: ['sid-mine'] }]);
    expect(await store.get('mine')).toBeUndefined();

    await otherSession('down', 'user-1', 'sid-down');
    identity.by.revokeSession = 'throw';
    identity.calls = [];
    const down = { cookie: `${sessionCookieName(config)}=down`, 'x-csrf-token': 'csrf-down' };
    expect(
      (await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: down })).statusCode,
    ).toBe(204);
    expect(await store.get('down')).toBeUndefined();
    // identity did not answer: tried a second time, then the BFF session goes anyway
    expect(identity.calls).toEqual([
      { op: 'revokeSession', args: ['sid-down'] },
      { op: 'revokeSession', args: ['sid-down'] },
    ]);
    // an answer is final: a session identity already ended (404) is not asked for again
    await otherSession('gone', 'user-1', 'sid-gone');
    identity.by.revokeSession = { status: 404, body: { code: 'session_not_found' } };
    identity.calls = [];
    const gone = { cookie: `${sessionCookieName(config)}=gone`, 'x-csrf-token': 'csrf-gone' };
    expect(
      (await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: gone })).statusCode,
    ).toBe(204);
    expect(identity.calls).toEqual([{ op: 'revokeSession', args: ['sid-gone'] }]);
    expect(await store.get('gone')).toBeUndefined();
    // a session without a sid (made before it was kept) just ends here
    identity.calls = [];
    expect(
      (await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers })).statusCode,
    ).toBe(204);
    expect(identity.calls).toEqual([]);
  });
});

describe('G17: sign out all other devices', () => {
  const OTHERS = '/api/v1/account/sessions/sign-out-others';

  it('ends the BFF sessions of the identity sessions that ended, keeps this one and anyone else', async () => {
    await otherSession('phone', 'user-1', 'sid-phone');
    await otherSession('tablet', 'user-1', 'sid-tablet');
    await otherSession('stranger', 'user-2', 'sid-phone');
    identity.by.signOutOthers = { status: 200, body: { ended: ['sid-phone', 'sid-tablet'] } };
    const res = await app.inject({ method: 'POST', url: OTHERS, headers });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ended: 2 });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await store.get('phone')).toBeUndefined();
    expect(await store.get('tablet')).toBeUndefined();
    expect(await store.get('stranger')).toBeDefined();
    expect(await store.get('sess-1')).toBeDefined();
  });

  it('a refusal or a malformed answer ends nothing', async () => {
    await otherSession('phone', 'user-1', 'sid-phone');
    identity.by.signOutOthers = { status: 409, body: { code: 'session_required' } };
    const refused = await app.inject({ method: 'POST', url: OTHERS, headers });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe('session_required');
    identity.by.signOutOthers = { status: 200, body: { ended: [42] } };
    expect((await app.inject({ method: 'POST', url: OTHERS, headers })).statusCode).toBe(502);
    expect(await store.get('phone')).toBeDefined();
  });

  it('needs a session and the CSRF header', async () => {
    expect((await app.inject({ method: 'POST', url: OTHERS })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'POST', url: OTHERS, headers: { cookie } })).statusCode,
    ).toBe(403);
    expect(identity.calls).toEqual([]);
  });
});

describe('G17: re-authentication with the password', () => {
  const REAUTH_PASSWORD = '/api/v1/account/reauthentication';

  it('passes the password on with the user own token and answers until when it counts', async () => {
    identity.by.reauthenticateWithPassword = {
      status: 200,
      body: { recentUntil: '2026-11-24T10:05:00Z' },
    };
    const res = await app.inject({
      method: 'POST',
      url: REAUTH_PASSWORD,
      headers,
      payload: { password: 'typed-again' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ recentUntil: '2026-11-24T10:05:00Z' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(identity.calls).toEqual([{ op: 'reauthenticateWithPassword', args: ['typed-again'] }]);
    // the password never reaches a log line
    expect(lines.join('')).not.toContain('typed-again');
  });

  it('passes identity refusals on: wrong password, locked', async () => {
    identity.by.reauthenticateWithPassword = { status: 403, body: { code: 'wrong_password' } };
    const wrong = await app.inject({
      method: 'POST',
      url: REAUTH_PASSWORD,
      headers,
      payload: { password: 'x' },
    });
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json().code).toBe('wrong_password');
    identity.by.reauthenticateWithPassword = { status: 429, body: { code: 'too_many_attempts' } };
    const locked = await app.inject({
      method: 'POST',
      url: REAUTH_PASSWORD,
      headers,
      payload: { password: 'x' },
    });
    expect(locked.statusCode).toBe(429);
  });

  it('refuses a missing, empty or oversized password and extra fields before calling identity', async () => {
    for (const payload of [
      {},
      { password: '' },
      { password: 'x'.repeat(129) },
      { password: 'x', extra: 1 },
    ]) {
      const res = await app.inject({ method: 'POST', url: REAUTH_PASSWORD, headers, payload });
      expect(res.statusCode).toBe(400);
    }
    expect(identity.calls).toEqual([]);
  });

  it('a gated change refused by identity reaches the client as reauthentication_required', async () => {
    identity.by.unlinkGoogle = { status: 403, body: { code: 'reauthentication_required' } };
    const res = await app.inject({ method: 'DELETE', url: GOOGLE, headers });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('reauthentication_required');
  });
});
