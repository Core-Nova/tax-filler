import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AdminFlagsClient } from '../src/clients/adminFlags.js';
import type { AdminUsageClient, UsageRange } from '../src/clients/adminUsage.js';
import type { IdentityAdminClient } from '../src/clients/identityAdmin.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { MemorySessionStore } from '../src/session.js';
import type { DocumentClient, FilingClient, UpstreamResponse } from '../src/upstream.js';

const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };

/** The sign-in `code` is the role list ("ADMIN" or "SUPPORT+ANALYST"); the token carries it back. */
class FakeAdminOidc implements OidcClient {
  refreshRoles: string | undefined;
  authorizeUrl(state: string) {
    return `http://identity.test/oauth2/authorize?client_id=taxfiller-admin&state=${state}`;
  }
  async exchangeCode(code: string): Promise<TokenSet> {
    return { accessToken: `access-${code}`, refreshToken: 'refresh-1', expiresInSeconds: 600 };
  }
  async refresh(): Promise<TokenSet> {
    return {
      accessToken: `access-${this.refreshRoles ?? 'ADMIN'}`,
      refreshToken: 'refresh-2',
      expiresInSeconds: 600,
    };
  }
  async verifyAccessToken(token: string): Promise<Identity> {
    return { userId: 'admin-1', roles: token.slice('access-'.length).split('+') };
  }
  async register(): Promise<{ status: number; body: unknown }> {
    return { status: 500, body: undefined };
  }
  async verifyEmail(): Promise<{ status: number; body: unknown }> {
    return { status: 500, body: undefined };
  }
  async requestPasswordReset(): Promise<{ status: number; body: unknown }> {
    return { status: 500, body: undefined };
  }
  async confirmPasswordReset(): Promise<{ status: number; body: unknown }> {
    return { status: 500, body: undefined };
  }
}

interface Call {
  op: string;
  token: string;
  args: unknown[];
}

/** Records what the BFF sent upstream and answers `next` (or throws when `down`). */
class FakeUpstream implements AdminFlagsClient, IdentityAdminClient, AdminUsageClient {
  calls: Call[] = [];
  next: UpstreamResponse = { status: 200, body: { ok: true } };
  down = false;
  private record(op: string, token: string, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, token, args });
    return this.down ? Promise.reject(new Error('connection refused')) : Promise.resolve(this.next);
  }
  list(token: string, environment: string | undefined) {
    return this.record('flags.list', token, environment);
  }
  update(token: string, key: string, environment: string | undefined, rule: unknown) {
    return this.record('flags.update', token, key, environment, rule);
  }
  history(token: string, key: string, environment: string | undefined) {
    return this.record('flags.history', token, key, environment);
  }
  evaluate(token: string, key: string, query: string) {
    return this.record('flags.evaluate', token, key, query);
  }
  findUsers(token: string, email: string) {
    return this.record('users.find', token, email);
  }
  userAction(token: string, userId: string, action: string) {
    return this.record('users.action', token, userId, action);
  }
  setRoles(token: string, userId: string, roles: string[]) {
    return this.record('users.roles', token, userId, roles);
  }
  summary(token: string) {
    return this.record('usage.summary', token);
  }
  daily(token: string, range: UsageRange) {
    return this.record('usage.daily', token, range);
  }
  funnel(token: string, range: UsageRange) {
    return this.record('usage.funnel', token, range);
  }
  sessions(token: string, userId: string) {
    return this.record('users.sessions', token, userId);
  }
}

function jar(res: { cookies: { name: string; value: string }[] }) {
  return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
}
function cookieHeader(values: Record<string, string>) {
  return Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

let app: FastifyInstance;
let upstream: FakeUpstream;
let oidc: FakeAdminOidc;

async function make(env: Record<string, string> = {}) {
  const config = loadConfig({ LOG_LEVEL: 'silent', ...env });
  upstream = new FakeUpstream();
  oidc = new FakeAdminOidc();
  const store = new MemorySessionStore();
  app = await buildApp({
    config,
    store: new MemorySessionStore(),
    oidc: new FakeAdminOidc(),
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    admin: {
      sessions: new AdminSessionService(oidc, store, { idleSeconds: 900, maxMs: 28_800_000 }),
      proxy: new AdminProxyService(upstream, upstream, upstream),
    },
  });
}

/** Signs in through login and callback, as the browser would, and returns cookie header and CSRF token. */
async function signIn(roles: string) {
  const login = await app.inject({
    method: 'GET',
    url: '/api/admin/auth/login',
    headers: ADMIN_HEADERS,
  });
  const state = jar(login)['tf_admin_login'] as string;
  const callback = await app.inject({
    method: 'GET',
    url: `/api/admin/auth/callback?code=${encodeURIComponent(roles)}&state=${state}`,
    headers: { host: 'localhost:8088', cookie: cookieHeader({ tf_admin_login: state }) },
  });
  const cookies = jar(callback);
  const cookie = cookieHeader({ tf_admin: cookies['tf_admin'] ?? '' });
  const me = await app.inject({
    method: 'GET',
    url: '/api/admin/me',
    headers: { ...ADMIN_HEADERS, cookie },
  });
  return { login, callback, cookie, csrf: (me.json() as { csrfToken: string }).csrfToken };
}

function call(
  who: { cookie: string; csrf: string },
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  payload?: unknown,
) {
  return app.inject({
    method,
    url,
    headers: { ...ADMIN_HEADERS, cookie: who.cookie, 'x-csrf-token': who.csrf },
    ...(payload !== undefined ? { payload: payload as object } : {}),
  });
}

beforeEach(async () => {
  await make();
});

afterEach(async () => {
  await app.close();
});

describe('admin origin', () => {
  it('answers 404 without the admin origin or host', async () => {
    const bare = await app.inject({ method: 'GET', url: '/api/admin/auth/login' });
    const taxpayer = await app.inject({
      method: 'GET',
      url: '/api/admin/me',
      headers: { origin: 'http://localhost:8082', host: 'localhost:8080' },
    });
    expect(bare.statusCode).toBe(404);
    expect(taxpayer.statusCode).toBe(404);
    expect(taxpayer.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers a preflight from the admin origin with credentials and nothing else', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/api/admin/flags',
      headers: ADMIN_HEADERS,
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ADMIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(String(res.headers['access-control-allow-headers'])).toContain('x-csrf-token');
  });

  it('does not answer a preflight from the taxpayer app on the admin path', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/api/admin/flags',
      headers: { origin: 'http://localhost:8082', host: 'localhost:8080' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('leaves the taxpayer API alone', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
  });
});

describe('admin sign-in and cookie', () => {
  it('redirects to identity as the admin client and binds the attempt to the browser', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/auth/login',
      headers: ADMIN_HEADERS,
    });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('client_id=taxfiller-admin');
    const bound = res.cookies.find((c) => c.name === 'tf_admin_login');
    expect(bound?.httpOnly).toBe(true);
    expect(bound?.path).toBe('/api/admin/auth');
  });

  it('sets an HttpOnly tf_admin cookie and lands on the admin app', async () => {
    const { callback } = await signIn('ADMIN');
    expect(callback.statusCode).toBe(302);
    expect(callback.headers.location).toBe(ADMIN);
    const cookie = callback.cookies.find((c) => c.name === 'tf_admin');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Lax');
    expect(cookie?.path).toBe('/');
    expect(cookie?.secure).toBeFalsy();
    expect(callback.cookies.some((c) => c.name === 'tf_session')).toBe(false);
  });

  it('uses __Host-tf_admin, Secure, when COOKIE_SECURE is on', async () => {
    await app.close();
    await make({ COOKIE_SECURE: 'true' });
    const { callback } = await signIn('ADMIN');
    const cookie = callback.cookies.find((c) => c.name === '__Host-tf_admin');
    expect(cookie?.secure).toBe(true);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.path).toBe('/');
    expect(cookie?.domain).toBeUndefined();
  });

  it('refuses a callback whose state is not the one bound to this browser', async () => {
    const login = await app.inject({
      method: 'GET',
      url: '/api/admin/auth/login',
      headers: ADMIN_HEADERS,
    });
    const state = jar(login)['tf_admin_login'] as string;
    const res = await app.inject({
      method: 'GET',
      url: `/api/admin/auth/callback?code=ADMIN&state=${state}`,
      headers: { host: 'localhost:8088', cookie: cookieHeader({ tf_admin_login: 'other' }) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('gives no session to a user without an admin role', async () => {
    const { callback } = await signIn('TAX_USER');
    expect(callback.headers.location).toContain('signin_error=not_admin');
    expect(callback.cookies.some((c) => c.name === 'tf_admin')).toBe(false);
  });

  it('returns user, roles and csrfToken from /me and 401 without a session', async () => {
    const anonymous = await app.inject({
      method: 'GET',
      url: '/api/admin/me',
      headers: ADMIN_HEADERS,
    });
    expect(anonymous.statusCode).toBe(401);
    const who = await signIn('SUPPORT');
    const me = await app.inject({
      method: 'GET',
      url: '/api/admin/me',
      headers: { ...ADMIN_HEADERS, cookie: who.cookie },
    });
    expect(me.json()).toMatchObject({
      user: { id: 'admin-1' },
      roles: ['SUPPORT'],
      csrfToken: who.csrf,
    });
  });

  it('does not accept a taxpayer session cookie', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/me',
      headers: { ...ADMIN_HEADERS, cookie: 'tf_session=anything' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('ends the session on logout', async () => {
    const who = await signIn('ADMIN');
    const out = await call(who, 'POST', '/api/admin/auth/logout');
    expect(out.statusCode).toBe(204);
    const after = await app.inject({
      method: 'GET',
      url: '/api/admin/me',
      headers: { ...ADMIN_HEADERS, cookie: who.cookie },
    });
    expect(after.statusCode).toBe(401);
  });
});

describe('admin CSRF', () => {
  it('rejects a changing request without the token, with problem+json', async () => {
    const who = await signIn('ADMIN');
    const res = await app.inject({
      method: 'PUT',
      url: '/api/admin/users/u1/roles',
      headers: { ...ADMIN_HEADERS, cookie: who.cookie },
      payload: { roles: ['SUPPORT'] },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'csrf_token_invalid' });
    expect(upstream.calls).toHaveLength(0);
  });

  it('rejects a wrong token and accepts the right one', async () => {
    const who = await signIn('SUPPORT');
    const wrong = await call({ ...who, csrf: 'nope' }, 'POST', '/api/admin/users/u1/lock');
    const right = await call(who, 'POST', '/api/admin/users/u1/lock');
    expect(wrong.statusCode).toBe(403);
    expect(right.statusCode).toBe(200);
  });
});

describe('admin roles', () => {
  const flagCalls: [string, 'GET' | 'PUT', string][] = [
    ['list', 'GET', '/api/admin/flags'],
    ['history', 'GET', '/api/admin/flags/documents.qr_handoff/history'],
    ['evaluate', 'GET', '/api/admin/flags/documents.qr_handoff/evaluate?subject=u1'],
  ];
  const rule = { everyone: true, percentage: null, allowList: [], roles: [], variant: null };

  it.each(flagCalls)('lets only ADMIN use flags (%s)', async (_name, method, url) => {
    for (const role of ['SUPPORT', 'ANALYST']) {
      const res = await call(await signIn(role), method, url);
      expect(res.statusCode).toBe(403);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json()).toMatchObject({ code: 'staff_role_required' });
    }
    expect(upstream.calls).toHaveLength(0);
    expect((await call(await signIn('ADMIN'), method, url)).statusCode).toBe(200);
  });

  it('refuses a flag change from SUPPORT and ANALYST', async () => {
    for (const role of ['SUPPORT', 'ANALYST']) {
      const res = await call(await signIn(role), 'PUT', '/api/admin/flags/a.b', rule);
      expect(res.statusCode).toBe(403);
    }
    expect(upstream.calls).toHaveLength(0);
  });

  it('lets SUPPORT and ADMIN, not ANALYST, find users', async () => {
    const url = '/api/admin/users?email=a%40example.test';
    expect((await call(await signIn('ANALYST'), 'GET', url)).statusCode).toBe(403);
    expect((await call(await signIn('SUPPORT'), 'GET', url)).statusCode).toBe(200);
    expect((await call(await signIn('ADMIN'), 'GET', url)).statusCode).toBe(200);
    expect(upstream.calls.map((c) => c.op)).toEqual(['users.find', 'users.find']);
  });

  it('lets only ADMIN change roles', async () => {
    const url = '/api/admin/users/u1/roles';
    expect((await call(await signIn('SUPPORT'), 'PUT', url, { roles: ['ADMIN'] })).statusCode).toBe(
      403,
    );
    expect((await call(await signIn('ADMIN'), 'PUT', url, { roles: ['SUPPORT'] })).statusCode).toBe(
      200,
    );
    expect(upstream.calls).toHaveLength(1);
  });

  it('uses the union of roles for a user who has several', async () => {
    const res = await call(await signIn('ANALYST+SUPPORT'), 'POST', '/api/admin/users/u1/unlock');
    expect(res.statusCode).toBe(200);
  });
});

describe('admin flags proxy', () => {
  it('forwards list with the admin token and the environment', async () => {
    const who = await signIn('ADMIN');
    upstream.next = { status: 200, body: { environment: 'staging', flags: [] } };
    const res = await call(who, 'GET', '/api/admin/flags?environment=staging');
    expect(res.json()).toEqual({ environment: 'staging', flags: [] });
    expect(upstream.calls[0]).toEqual({
      op: 'flags.list',
      token: 'access-ADMIN',
      args: ['staging'],
    });
  });

  it('rejects an unknown environment', async () => {
    const res = await call(await signIn('ADMIN'), 'GET', '/api/admin/flags?environment=moon');
    expect(res.statusCode).toBe(400);
    expect(upstream.calls).toHaveLength(0);
  });

  it('forwards a valid rule and refuses an invalid one', async () => {
    const who = await signIn('ADMIN');
    const rule = {
      everyone: false,
      percentage: 25,
      allowList: ['u1'],
      roles: ['ADMIN'],
      variant: null,
    };
    expect((await call(who, 'PUT', '/api/admin/flags/documents.qr_handoff', rule)).statusCode).toBe(
      200,
    );
    expect(upstream.calls[0]?.args).toEqual(['documents.qr_handoff', undefined, rule]);
    for (const bad of [
      { ...rule, percentage: 101 },
      { ...rule, extra: true },
      { everyone: true },
    ]) {
      const res = await call(who, 'PUT', '/api/admin/flags/documents.qr_handoff', bad);
      expect(res.statusCode).toBe(400);
    }
    expect((await call(who, 'PUT', '/api/admin/flags/..%2Fx', rule)).statusCode).toBe(400);
    expect(upstream.calls).toHaveLength(1);
  });

  it('relays history and evaluate', async () => {
    const who = await signIn('ADMIN');
    await call(who, 'GET', '/api/admin/flags/a.b/history');
    await call(who, 'GET', '/api/admin/flags/a.b/evaluate?subject=u1&roles=ADMIN');
    expect(upstream.calls.map((c) => [c.op, c.args])).toEqual([
      ['flags.history', ['a.b', undefined]],
      ['flags.evaluate', ['a.b', 'subject=u1&roles=ADMIN']],
    ]);
  });

  it('keeps an upstream client error code and hides upstream failures', async () => {
    const who = await signIn('ADMIN');
    upstream.next = { status: 404, body: { code: 'flag_not_found', detail: 'internal' } };
    const missing = await call(who, 'GET', '/api/admin/flags/a.b/history');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: 'flag_not_found' });
    expect(JSON.stringify(missing.json())).not.toContain('internal');
    upstream.next = { status: 500, body: { trace: 'secret' } };
    const broken = await call(who, 'GET', '/api/admin/flags');
    expect(broken.statusCode).toBe(502);
    upstream.down = true;
    const down = await call(who, 'GET', '/api/admin/flags');
    expect(down.statusCode).toBe(502);
    expect(down.json()).toMatchObject({ code: 'upstream_unavailable' });
  });
});

describe('admin usage proxy', () => {
  const RANGE = '?from=2026-11-01&to=2026-11-16&taxYear=2026';

  it('forwards the summary for ANALYST and ADMIN with their own token', async () => {
    upstream.next = { status: 200, body: { periods: { today: {}, '7d': {}, '30d': {} } } };
    const analyst = await call(await signIn('ANALYST'), 'GET', '/api/admin/usage/summary');
    const admin = await call(await signIn('ADMIN'), 'GET', '/api/admin/usage/summary');
    expect(analyst.statusCode).toBe(200);
    expect(admin.json()).toEqual({ periods: { today: {}, '7d': {}, '30d': {} } });
    expect(upstream.calls.map((c) => [c.op, c.token])).toEqual([
      ['usage.summary', 'access-ANALYST'],
      ['usage.summary', 'access-ADMIN'],
    ]);
  });

  it('forwards daily and funnel with the validated range', async () => {
    const who = await signIn('ANALYST');
    await call(who, 'GET', `/api/admin/usage/daily${RANGE}`);
    await call(who, 'GET', '/api/admin/usage/funnel?from=2026-01-01&to=2026-01-31');
    expect(upstream.calls[0]).toEqual({
      op: 'usage.daily',
      token: 'access-ANALYST',
      args: [{ from: '2026-11-01', to: '2026-11-16', taxYear: 2026 }],
    });
    expect(upstream.calls[1]?.args).toEqual([{ from: '2026-01-01', to: '2026-01-31' }]);
  });

  it('refuses SUPPORT without calling upstream', async () => {
    const who = await signIn('SUPPORT');
    for (const path of ['summary', 'daily' + RANGE, 'funnel' + RANGE]) {
      expect((await call(who, 'GET', `/api/admin/usage/${path}`)).statusCode).toBe(403);
    }
    expect(upstream.calls).toHaveLength(0);
  });

  it('rejects bad ranges before they leave the BFF', async () => {
    const who = await signIn('ADMIN');
    const bad = [
      '',
      '?from=2026-11-01',
      '?from=2026-11-16&to=2026-11-01',
      '?from=2026-02-30&to=2026-03-01',
      '?from=2025-01-01&to=2026-01-02',
      '?from=2026-11-01&to=2026-11-16&taxYear=abc',
      '?from=2026-11-01&to=2026-11-16&other=1',
    ];
    for (const query of bad) {
      expect((await call(who, 'GET', `/api/admin/usage/daily${query}`)).statusCode).toBe(400);
    }
    expect(upstream.calls).toHaveLength(0);
  });

  it('accepts exactly 366 days', async () => {
    const res = await call(
      await signIn('ADMIN'),
      'GET',
      '/api/admin/usage/funnel?from=2026-01-01&to=2027-01-01',
    );
    expect(res.statusCode).toBe(200);
  });

  it('answers 502 when admin-service is down', async () => {
    upstream.down = true;
    const res = await call(await signIn('ADMIN'), 'GET', '/api/admin/usage/summary');
    expect(res.statusCode).toBe(502);
  });
});

describe('admin users proxy', () => {
  it('looks a user up by exact email', async () => {
    const who = await signIn('SUPPORT');
    upstream.next = { status: 200, body: { users: [{ id: 'u1', status: 'active' }] } };
    const res = await call(who, 'GET', '/api/admin/users?email=ana%40example.test');
    expect(res.json()).toEqual({ users: [{ id: 'u1', status: 'active' }] });
    expect(upstream.calls[0]).toEqual({
      op: 'users.find',
      token: 'access-SUPPORT',
      args: ['ana@example.test'],
    });
    expect((await call(who, 'GET', '/api/admin/users?email=not-an-email')).statusCode).toBe(400);
    expect((await call(who, 'GET', '/api/admin/users')).statusCode).toBe(400);
  });

  it('forwards the four user actions and nothing else', async () => {
    const who = await signIn('SUPPORT');
    upstream.next = { status: 204, body: undefined };
    for (const action of ['lock', 'unlock', 'resend-verification', 'sign-out-everywhere']) {
      const res = await call(who, 'POST', `/api/admin/users/u-1/${action}`);
      expect(res.statusCode).toBe(204);
    }
    expect((await call(who, 'POST', '/api/admin/users/u-1/delete')).statusCode).toBe(400);
    expect(upstream.calls.map((c) => c.args)).toEqual([
      ['u-1', 'lock'],
      ['u-1', 'unlock'],
      ['u-1', 'resend-verification'],
      ['u-1', 'sign-out-everywhere'],
    ]);
  });

  it('forwards role changes from an ADMIN and validates them', async () => {
    const who = await signIn('ADMIN');
    const res = await call(who, 'PUT', '/api/admin/users/u1/roles', { roles: ['SUPPORT'] });
    expect(res.statusCode).toBe(200);
    expect(upstream.calls[0]).toMatchObject({ op: 'users.roles', args: ['u1', ['SUPPORT']] });
    const bad = await call(who, 'PUT', '/api/admin/users/u1/roles', { roles: ['support'] });
    expect(bad.statusCode).toBe(400);
  });

  it('lists sessions without returning anything the upstream did not send', async () => {
    const who = await signIn('SUPPORT');
    upstream.next = { status: 200, body: { sessions: [{ id: 's1' }] } };
    const res = await call(who, 'GET', '/api/admin/users/u1/sessions');
    expect(res.json()).toEqual({ sessions: [{ id: 's1' }] });
  });
});

async function signedIn(clock: { now: number }, fake: FakeAdminOidc) {
  const service = new AdminSessionService(fake, new MemorySessionStore(() => clock.now), {
    idleSeconds: 900,
    maxMs: 28_800_000,
    now: () => clock.now,
  });
  const { state } = await service.begin();
  const result = await service.complete('ADMIN', state);
  if (!result.ok) throw new Error('sign-in failed');
  return { service, id: result.session.id };
}

describe('AdminSessionService', () => {
  const options = { idleSeconds: 900, maxMs: 28_800_000 };

  it('renews the token and re-reads roles when the access token is about to expire', async () => {
    const clock = { now: 1_800_000_000_000 };
    const fake = new FakeAdminOidc();
    const { service, id } = await signedIn(clock, fake);
    clock.now += 11 * 60_000;
    const renewed = await service.authenticate(id);
    expect(renewed?.accessToken).toBe('access-ADMIN');
  });

  it('ends the session when the renewed token has no admin role any more', async () => {
    const clock = { now: 1_800_000_000_000 };
    const fake = new FakeAdminOidc();
    const { service, id } = await signedIn(clock, fake);
    fake.refreshRoles = 'TAX_USER';
    clock.now += 11 * 60_000;
    expect(await service.authenticate(id)).toBeUndefined();
    expect(await service.authenticate(id)).toBeUndefined();
  });

  it('ends after 15 idle minutes and after 8 hours however active (P09)', async () => {
    const clock = { now: 1_800_000_000_000 };
    const idle = await signedIn(clock, new FakeAdminOidc());
    clock.now += 14 * 60_000;
    expect(await idle.service.authenticate(idle.id)).toBeDefined();
    clock.now += 15 * 60_000 + 1000;
    expect(await idle.service.authenticate(idle.id)).toBeUndefined();

    const busy = await signedIn(clock, new FakeAdminOidc());
    const end = clock.now + 8 * 3600_000;
    while (clock.now + 10 * 60_000 < end) {
      clock.now += 10 * 60_000;
      expect(await busy.service.authenticate(busy.id)).toBeDefined();
    }
    clock.now = end + 1000;
    expect(await busy.service.authenticate(busy.id)).toBeUndefined();
  });

  it('uses a state value once', async () => {
    const service = new AdminSessionService(new FakeAdminOidc(), new MemorySessionStore(), options);
    const { state } = await service.begin();
    expect((await service.complete('ADMIN', state)).ok).toBe(true);
    expect(await service.complete('ADMIN', state)).toEqual({ ok: false, reason: 'invalid_state' });
  });
});
