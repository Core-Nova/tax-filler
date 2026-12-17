import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type {
  BreakGlassClient,
  BreakGlassDecision,
  BreakGlassReader,
  NewBreakGlassRequest,
} from '../src/clients/breakGlass.js';
import { MemoryBreakGlassStore } from '../src/clients/breakGlassStore.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { BreakGlassService } from '../src/services/breakGlass.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const START = Date.parse('2026-12-15T10:00:00Z');
const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };
const USER = '5b0c7a52-3f1e-4d2a-9b8c-1a2b3c4d5e6f';
const CASE_ID = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';
const TOKEN_MINUTES = 30;

let clock = START;
const now = () => clock;

interface Row {
  id: string;
  ticket: string;
  reason: string;
  userId: string;
  requestedBy: string;
  status: string;
  decidedBy: string | null;
  createdAt: string;
  expiresAt: string | null;
  endedAt: string | null;
}

/** The staff member a token belongs to: `access-<ROLES>:<user>`. */
const staffOf = (token: string) => token.split(':')[1] ?? '';
const reply = (status: number, body?: unknown): Promise<UpstreamResponse> =>
  Promise.resolve({ status, body });

/** identity-service's break-glass rules in miniature: four eyes, open once, the token's expiry, early end. */
class FakeIdentity implements BreakGlassClient {
  rows = new Map<string, Row>();
  calls: { op: string; token: string }[] = [];
  private seq = 0;

  request(token: string, body: NewBreakGlassRequest) {
    this.calls.push({ op: 'request', token });
    this.seq += 1;
    const id = `00000000-0000-4000-8000-00000000000${this.seq}`;
    const row: Row = {
      id,
      ...body,
      requestedBy: staffOf(token),
      status: 'pending',
      decidedBy: null,
      createdAt: new Date(clock).toISOString(),
      expiresAt: null,
      endedAt: null,
    };
    this.rows.set(id, row);
    return reply(201, row);
  }
  mine(token: string) {
    this.calls.push({ op: 'mine', token });
    const items = [...this.rows.values()].filter((r) => r.requestedBy === staffOf(token));
    return reply(200, { items });
  }
  pending(token: string) {
    this.calls.push({ op: 'pending', token });
    return reply(200, { items: [...this.rows.values()].filter((r) => r.status === 'pending') });
  }
  decide(token: string, id: string, decision: BreakGlassDecision) {
    this.calls.push({ op: decision, token });
    const row = this.rows.get(id);
    if (!row) return reply(404, { code: 'break_glass_not_found' });
    if (row.requestedBy === staffOf(token)) return reply(403, { code: 'second_admin_required' });
    if (row.status !== 'pending') return reply(409, { code: 'break_glass_not_pending' });
    row.status = decision === 'approve' ? 'approved' : 'rejected';
    row.decidedBy = staffOf(token);
    return reply(200, row);
  }
  open(token: string, id: string) {
    this.calls.push({ op: 'open', token });
    const row = this.rows.get(id);
    if (!row || row.requestedBy !== staffOf(token))
      return reply(404, { code: 'break_glass_not_found' });
    if (row.status !== 'approved') return reply(409, { code: 'break_glass_not_approved' });
    row.status = 'opened';
    row.expiresAt = new Date(clock + TOKEN_MINUTES * 60_000).toISOString();
    return reply(200, {
      accessToken: `bg-token-${id}`,
      tokenType: 'Bearer',
      expiresAt: row.expiresAt,
    });
  }
  end(token: string, id: string) {
    this.calls.push({ op: 'end', token });
    const row = this.rows.get(id);
    if (!row || row.requestedBy !== staffOf(token))
      return reply(404, { code: 'break_glass_not_found' });
    if (row.status !== 'opened' || Date.parse(row.expiresAt ?? '') <= clock) {
      return reply(409, { code: 'break_glass_not_open' });
    }
    row.status = 'ended';
    row.endedAt = new Date(clock).toISOString();
    return reply(200, row);
  }
}

/** filing-service reads: only a live break-glass token works, as the decision function would have it. */
class FakeReader implements BreakGlassReader {
  calls: { op: string; token: string; caseId?: string }[] = [];
  rejectAll = false;
  constructor(private identity: FakeIdentity) {}

  private live(token: string): boolean {
    const row = this.identity.rows.get(token.replace('bg-token-', ''));
    return !this.rejectAll && row?.status === 'opened' && Date.parse(row.expiresAt ?? '') > clock;
  }
  private answer(op: string, token: string, body: unknown, caseId?: string) {
    this.calls.push({ op, token, ...(caseId ? { caseId } : {}) });
    return this.live(token) ? reply(200, body) : reply(401);
  }
  cases(token: string) {
    return this.answer('cases', token, [{ id: CASE_ID, taxYear: 2025, status: 'in_progress' }]);
  }
  getCase(token: string, caseId: string) {
    return this.answer('case', token, { id: caseId, taxYear: 2025 }, caseId);
  }
  answers(token: string, caseId: string) {
    return this.answer('answers', token, { case: { id: caseId }, answers: { q1: true } }, caseId);
  }
  documents(token: string, caseId: string) {
    return this.answer('documents', token, { documents: [] }, caseId);
  }
}

/** The sign-in `code` is `<ROLES>:<user>` ("SUPPORT:support-1", "SUPPORT+ADMIN:both-1"). */
const staffOidc: OidcClient = {
  ...oidc,
  authorizeUrl: (state: string) =>
    `http://identity.test/oauth2/authorize?client_id=taxfiller-admin&state=${state}`,
  exchangeCode: async (code: string): Promise<TokenSet> => ({
    accessToken: `access-${code}`,
    refreshToken: 'refresh-1',
    expiresInSeconds: 7200,
  }),
  verifyAccessToken: async (token: string): Promise<Identity> => {
    const [roles = '', user = ''] = token.slice('access-'.length).split(':');
    return { userId: user, roles: roles.split('+') };
  },
};

let app: FastifyInstance;
let identity: FakeIdentity;
let reader: FakeReader;
let lines: string[];

beforeEach(async () => {
  clock = START;
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  identity = new FakeIdentity();
  reader = new FakeReader(identity);
  const unused = {} as never;
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'info' }),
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
      breakGlass: new BreakGlassService(identity, reader, new MemoryBreakGlassStore(now), now),
    },
    logStream,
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
  return { cookie, csrf: (me.json() as { csrfToken: string }).csrfToken };
}

function call(who: Staff, method: 'GET' | 'POST', url: string, payload?: object, csrf = true) {
  return app.inject({
    method,
    url,
    headers: {
      ...ADMIN_HEADERS,
      cookie: who.cookie,
      ...(csrf ? { 'x-csrf-token': who.csrf } : {}),
    },
    ...(payload !== undefined ? { payload } : {}),
  });
}

const body = { userId: USER, reason: 'user_request', ticket: 'T-1042' };

/** Support files, the admin approves; returns the request id. */
async function approvedRequest(support: Staff, admin: Staff): Promise<string> {
  const filed = await call(support, 'POST', '/api/admin/break-glass', body);
  expect(filed.statusCode).toBe(201);
  const id = (filed.json() as { id: string }).id;
  expect((await call(admin, 'POST', `/api/admin/break-glass/${id}/approve`)).statusCode).toBe(200);
  return id;
}

function fileAs(who: Staff, payload: object, csrf = true) {
  return call(who, 'POST', '/api/admin/break-glass', payload, csrf);
}

describe('break-glass in the admin panel', () => {
  it('support asks, a second staff member approves, support opens and reads the case with a token it never sees', async () => {
    const support = await signIn('SUPPORT:support-1');
    const admin = await signIn('ADMIN:admin-1');
    const filed = await call(support, 'POST', '/api/admin/break-glass', body);
    expect(filed.statusCode).toBe(201);
    const id = (filed.json() as { id: string }).id;
    const queue = await call(admin, 'GET', '/api/admin/break-glass/pending');
    expect((queue.json() as { items: { id: string }[] }).items.map((i) => i.id)).toEqual([id]);
    expect((await call(admin, 'POST', `/api/admin/break-glass/${id}/approve`)).statusCode).toBe(
      200,
    );
    const mine = await call(support, 'GET', '/api/admin/break-glass/mine');
    expect((mine.json() as { items: { status: string }[] }).items[0]?.status).toBe('approved');

    const opened = await call(support, 'POST', `/api/admin/break-glass/${id}/open`);
    expect(opened.statusCode).toBe(200);
    expect(opened.json()).toEqual({
      id,
      userId: USER,
      ticket: 'T-1042',
      reason: 'user_request',
      expiresAt: '2026-12-15T10:30:00.000Z',
    });
    const active = await call(support, 'GET', '/api/admin/break-glass/active');
    expect(active.json()).toEqual(opened.json());

    const base = `/api/admin/break-glass/${id}`;
    const cases = await call(support, 'GET', `${base}/cases`);
    const one = await call(support, 'GET', `${base}/cases/${CASE_ID}`);
    const answers = await call(support, 'GET', `${base}/cases/${CASE_ID}/answers`);
    const docs = await call(support, 'GET', `${base}/cases/${CASE_ID}/documents`);
    for (const res of [opened, active, cases, one, answers, docs]) {
      expect(res.statusCode).toBe(200);
      expect(res.body).not.toContain('bg-token');
    }
    expect(answers.json()).toEqual({ case: { id: CASE_ID }, answers: { q1: true } });
    expect(new Set(reader.calls.map((c) => c.token))).toEqual(new Set([`bg-token-${id}`]));
    // identity always saw the staff member's own token, so its decision records name the real person
    expect(identity.calls.map((c) => `${c.op}:${staffOf(c.token)}`)).toEqual([
      'request:support-1',
      'pending:admin-1',
      'approve:admin-1',
      'mine:support-1',
      'mine:support-1',
      'open:support-1',
    ]);
    expect(lines.join('')).not.toContain('bg-token');
  });

  it('keeps four eyes: nobody approves their own request, support has no queue, an admin files nothing', async () => {
    const both = await signIn('SUPPORT+ADMIN:both-1');
    const support = await signIn('SUPPORT:support-1');
    const admin = await signIn('ADMIN:admin-1');
    const filed = await call(both, 'POST', '/api/admin/break-glass', body);
    const id = (filed.json() as { id: string }).id;
    const own = await call(both, 'POST', `/api/admin/break-glass/${id}/approve`);
    expect(own.statusCode).toBe(403);
    expect(own.json().code).toBe('second_admin_required');
    const before = identity.calls.length;
    const queue = await call(support, 'GET', '/api/admin/break-glass/pending');
    expect(queue.statusCode).toBe(403);
    expect(queue.json().code).toBe('staff_role_required');
    expect((await call(support, 'POST', `/api/admin/break-glass/${id}/approve`)).statusCode).toBe(
      403,
    );
    expect((await call(admin, 'POST', '/api/admin/break-glass', body)).statusCode).toBe(403);
    expect((await call(admin, 'POST', `/api/admin/break-glass/${id}/open`)).statusCode).toBe(403);
    expect(identity.calls.length).toBe(before);
    // not yet approved: nothing to open
    const early = await call(both, 'POST', `/api/admin/break-glass/${id}/open`);
    expect(early.json().code).toBe('break_glass_not_approved');
  });

  it('opens only the caller own approved request, once, and only in the admin session that opened it', async () => {
    const support = await signIn('SUPPORT:support-1');
    const colleague = await signIn('SUPPORT:support-2');
    const admin = await signIn('ADMIN:admin-1');
    const id = await approvedRequest(support, admin);
    const theirs = await call(colleague, 'POST', `/api/admin/break-glass/${id}/open`);
    expect(theirs.statusCode).toBe(404);
    expect(theirs.json().code).toBe('break_glass_not_found');
    expect((await call(support, 'POST', `/api/admin/break-glass/${id}/open`)).statusCode).toBe(200);
    const again = await call(support, 'POST', `/api/admin/break-glass/${id}/open`);
    expect(again.json().code).toBe('break_glass_already_open');
    const read = await call(colleague, 'GET', `/api/admin/break-glass/${id}/cases`);
    expect(read.statusCode).toBe(404);
    expect(read.json().code).toBe('break_glass_not_open');
    // the same person in a second browser has no open session either
    const elsewhere = await signIn('SUPPORT:support-1');
    expect((await call(elsewhere, 'GET', `/api/admin/break-glass/${id}/cases`)).statusCode).toBe(
      404,
    );
  });
});

describe('break-glass expiry, early end and input', () => {
  it('expires after 30 minutes: reads stop, the banner goes and the token is dropped', async () => {
    const support = await signIn('SUPPORT:support-1');
    const admin = await signIn('ADMIN:admin-1');
    const id = await approvedRequest(support, admin);
    await call(support, 'POST', `/api/admin/break-glass/${id}/open`);
    clock += 29 * 60_000;
    expect((await call(support, 'GET', `/api/admin/break-glass/${id}/cases`)).statusCode).toBe(200);
    clock += 60_000;
    const late = await call(support, 'GET', `/api/admin/break-glass/${id}/cases`);
    expect(late.statusCode).toBe(410);
    expect(late.json().code).toBe('break_glass_expired');
    const active = await call(support, 'GET', '/api/admin/break-glass/active');
    expect(active.json().code).toBe('break_glass_not_open');
    expect(reader.calls).toHaveLength(1);
  });

  it('drops the token when filing refuses it before the BFF clock says so', async () => {
    const support = await signIn('SUPPORT:support-1');
    const admin = await signIn('ADMIN:admin-1');
    const id = await approvedRequest(support, admin);
    await call(support, 'POST', `/api/admin/break-glass/${id}/open`);
    reader.rejectAll = true;
    const res = await call(support, 'GET', `/api/admin/break-glass/${id}/cases/${CASE_ID}`);
    expect(res.json().code).toBe('break_glass_expired');
    expect((await call(support, 'GET', '/api/admin/break-glass/active')).statusCode).toBe(404);
  });

  it('ends early: the token is gone at once and identity records the end', async () => {
    const support = await signIn('SUPPORT:support-1');
    const admin = await signIn('ADMIN:admin-1');
    const id = await approvedRequest(support, admin);
    await call(support, 'POST', `/api/admin/break-glass/${id}/open`);
    const ended = await call(support, 'POST', `/api/admin/break-glass/${id}/end`);
    expect(ended.statusCode).toBe(200);
    expect(ended.json().status).toBe('ended');
    expect(identity.rows.get(id)?.endedAt).toBe('2026-12-15T10:00:00.000Z');
    const read = await call(support, 'GET', `/api/admin/break-glass/${id}/cases`);
    expect(read.json().code).toBe('break_glass_not_open');
    expect(reader.calls).toHaveLength(0);
    // ending again (or after expiry at identity) is not an error for the panel
    expect((await call(support, 'POST', `/api/admin/break-glass/${id}/end`)).statusCode).toBe(204);
  });

  it('refuses free text, unknown reasons, bad ids and changes without the CSRF token', async () => {
    const support = await signIn('SUPPORT:support-1');
    const post = fileAs.bind(null, support);
    expect((await post({ ...body, ticket: 'the user said their name is X' })).statusCode).toBe(400);
    expect((await post({ ...body, reason: 'curiosity' })).statusCode).toBe(400);
    expect((await post({ ...body, userId: 'someone' })).statusCode).toBe(400);
    expect((await post({ ...body, note: 'extra' })).statusCode).toBe(400);
    expect((await post(body, false)).statusCode).toBe(403);
    expect((await call(support, 'POST', '/api/admin/break-glass/not-an-id/open')).statusCode).toBe(
      400,
    );
    expect(identity.calls).toEqual([]);
  });

  it('needs an admin session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/break-glass/mine',
      headers: ADMIN_HEADERS,
    });
    expect(res.statusCode).toBe(401);
  });
});
