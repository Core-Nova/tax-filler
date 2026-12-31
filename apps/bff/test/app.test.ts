import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sessionCookieName } from '../src/config.js';
import { RedisSessionStore, type Session } from '../src/session.js';
import { AppHarness, cookieHeader, cookiesOf, postJson, CONFIRM, REQUESTS } from './appHarness.js';

function defineSignInTests(h: AppHarness) {
  it('answers health without a session', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('refuses /me without a session, with a problem body', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/me' });
    expect(res.statusCode).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json().code).toBe('unauthenticated');
  });

  it('login redirects to identity with state and a PKCE challenge, and binds the browser', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/auth/login' });
    const location = new URL(res.headers.location as string);
    expect(location.searchParams.get('state')).toBeTruthy();
    expect(location.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const c = res.cookies.find((x) => x.name === 'tf_login')!;
    expect(c.httpOnly).toBe(true);
    expect(c.path).toBe('/api/v1/auth');
  });

  it("login passes the app's language on as ui_locales, and only bg or en", async () => {
    const cases: [string, string | null][] = [
      ['?ui_locales=bg', 'bg'],
      ['?ui_locales=en-GB', 'en'],
      ['?ui_locales=de', null],
      ['', null],
    ];
    for (const [query, expected] of cases) {
      const res = await h.app.inject({ method: 'GET', url: `/api/v1/auth/login${query}` });
      const location = new URL(res.headers.location as string);
      expect(location.searchParams.get('ui_locales')).toBe(expected);
    }
  });

  it('returns to the confirmation of a plan after sign-in, and only to a purchase id', async () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const app = h.config.APP_URL;
    const cases: [string, string][] = [
      [id, `${app}/account?confirmation=${id}`],
      ['https://elsewhere.example.test', app],
    ];
    for (const [confirmation, expected] of cases) {
      const query = new URLSearchParams({ confirmation }).toString();
      const login = await h.app.inject({ url: `/api/v1/auth/login?${query}` });
      const state = new URL(login.headers.location as string).searchParams.get('state') ?? '';
      const cookie = `tf_login=${state}`;
      const url = `/api/v1/auth/callback?code=c1&state=${state}`;
      const done = await h.app.inject({ url, headers: { cookie } });
      expect(done.headers.location).toBe(expected);
    }
  });

  it('callback creates a session cookie that scripts cannot read', async () => {
    const { cb } = await h.signIn();
    expect(cb.statusCode).toBe(302);
    expect(cb.headers.location).toBe(h.config.APP_URL);
    const c = cb.cookies.find((x) => x.name === 'tf_session')!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe('Lax');
    expect(c.path).toBe('/');
    expect(c.domain).toBeUndefined();
    // the cookie holds a random id, never a token
    expect(c.value).not.toContain('access-');
    expect(c.value.length).toBeGreaterThanOrEqual(43);
    expect(h.oidc.exchanges[0]!.verifier.length).toBeGreaterThanOrEqual(43);
  });

  it('uses the __Host- prefix and Secure when TLS is on', async () => {
    await h.make({ COOKIE_SECURE: 'true' });
    expect(sessionCookieName(h.config)).toBe('__Host-tf_session');
    const { cb } = await h.signIn();
    const c = cb.cookies.find((x) => x.name === '__Host-tf_session')!;
    expect(c.secure).toBe(true);
    expect(c.httpOnly).toBe(true);
    expect(c.path).toBe('/');
    expect(c.domain).toBeUndefined();
  });

  it('/me returns the user and roles but never the tokens', async () => {
    const { jar } = await h.signIn();
    const res = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ id: 'user-1', roles: ['TAX_USER'], via: 'cookie' });
    expect(body.csrfToken).toBeTruthy();
    expect(res.body).not.toContain('access-for');
    expect(res.body).not.toContain('refresh-1');
  });
}

function defineSessionBindingTests(h: AppHarness) {
  it('rejects a callback whose state does not match this browser', async () => {
    const login = await h.app.inject({ method: 'GET', url: '/api/v1/auth/login' });
    const jar = cookiesOf(login);
    const res = await h.app.inject({
      method: 'GET',
      url: '/api/v1/auth/callback?code=c1&state=forged-state',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('login_state_invalid');
    // and without the binding cookie at all
    const state = new URL(login.headers.location as string).searchParams.get('state');
    const res2 = await h.app.inject({
      method: 'GET',
      url: `/api/v1/auth/callback?code=c1&state=${state}`,
    });
    expect(res2.statusCode).toBe(400);
    expect(h.oidc.exchanges).toHaveLength(0);
  });

  it('a state value works only once', async () => {
    const { jar, state } = await h.signIn();
    const replay = await h.app.inject({
      method: 'GET',
      url: `/api/v1/auth/callback?code=c2&state=${state}`,
      headers: { cookie: cookieHeader({ ...jar, tf_login: state }) },
    });
    expect(replay.statusCode).toBe(400);
  });

  it('a failed code exchange creates no session', async () => {
    const { cb } = await h.signIn('bad');
    expect(cb.statusCode).toBe(400);
    expect(cb.json().code).toBe('login_failed');
    expect(h.store.size()).toBe(0);
  });

  it('issues a new session id at every sign-in and drops the old one (no fixation)', async () => {
    const first = await h.signIn('c1');
    const oldId = first.jar['tf_session']!;
    const second = await h.signIn('c2', first.jar);
    const newId = second.jar['tf_session']!;
    expect(newId).not.toBe(oldId);
    expect(await h.store.get(oldId)).toBeUndefined();
    // a planted id is ignored
    const planted = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: 'tf_session=attacker-chosen-id' },
    });
    expect(planted.statusCode).toBe(401);
  });

  it("keeps identity's session id with the session, never in the browser", async () => {
    const { jar } = await h.signIn('c3-sid');
    const id = jar['tf_session']!;
    expect((await h.store.get(id))?.sid).toBe('sid-of-access-for-c3-sid');
    const me = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(me.body).not.toContain('sid-of');
  });
}

function defineCsrfAndExpiryTests(h: AppHarness) {
  it('changing requests need the CSRF token; reads do not', async () => {
    const { jar } = await h.signIn();
    const me = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    const csrf = me.json().csrfToken as string;

    const without = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(without.statusCode).toBe(403);
    expect(without.json().code).toBe('csrf_token_invalid');

    const wrong = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar), 'x-csrf-token': 'x'.repeat(csrf.length) },
    });
    expect(wrong.statusCode).toBe(403);

    const ok = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar), 'x-csrf-token': csrf },
    });
    expect(ok.statusCode).toBe(204);
  });

  it('logout ends the session on the server, not only in the browser', async () => {
    const { jar } = await h.signIn();
    const csrf = (
      await h.app.inject({
        method: 'GET',
        url: '/api/v1/me',
        headers: { cookie: cookieHeader(jar) },
      })
    ).json().csrfToken;
    await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar), 'x-csrf-token': csrf },
    });
    // replaying the old cookie no longer works
    const after = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(after.statusCode).toBe(401);
  });

  it('expires after the idle time and after the maximum lifetime', async () => {
    const { jar } = await h.signIn();
    h.clock += (h.config.SESSION_IDLE_MINUTES * 60 + 1) * 1000;
    const idle = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(idle.statusCode).toBe(401);

    const again = await h.signIn('c3');
    // keep it active every ten minutes, past the absolute limit
    const steps = (h.config.SESSION_MAX_HOURS * 60) / 10 + 1;
    let last = 200;
    for (let i = 0; i < steps; i += 1) {
      h.clock += 10 * 60 * 1000;
      last = (
        await h.app.inject({
          method: 'GET',
          url: '/api/v1/me',
          headers: { cookie: cookieHeader(again.jar) },
        })
      ).statusCode;
    }
    expect(last).toBe(401);
  });
}

function defineBearerAndRegistrationTests(h: AppHarness) {
  it('refreshes the access token before it expires and ends the session if refresh fails', async () => {
    const { jar } = await h.signIn();
    h.clock += 9.5 * 60 * 1000; // 30 seconds before the access token expires
    const res = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(res.statusCode).toBe(200);
    expect(h.oidc.refreshes).toBe(1);
    const stored = (await h.store.get(jar['tf_session']!)) as Session;
    expect(stored.accessToken).toBe('access-refreshed-1');
    expect(stored.refreshToken).toBe('refresh-2'); // rotated

    h.oidc.failRefresh = true;
    h.clock += 9.5 * 60 * 1000;
    const dead = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(dead.statusCode).toBe(401);
    expect(await h.store.get(jar['tf_session']!)).toBeUndefined();
  });

  it('accepts a bearer token from the mobile app and refuses a bad one', async () => {
    const ok = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().via).toBe('bearer');
    expect(ok.json().csrfToken).toBeUndefined();
    const bad = await h.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { authorization: 'Bearer nonsense' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().code).toBe('invalid_token');
  });

  it('registration and email verification pass through with stable codes', async () => {
    expect(
      (
        await postJson(h.app, '/api/v1/auth/register', {
          email: 'a@example.test',
          password: 'long enough pw',
        })
      ).statusCode,
    ).toBe(202);
    const weak = await postJson(h.app, '/api/v1/auth/register', {
      email: 'a@example.test',
      password: 'short',
    });
    expect(weak.statusCode).toBe(400);
    expect(weak.json().code).toBe('weak_password');
    const invalid = await postJson(h.app, '/api/v1/auth/register', {
      email: 'nope',
      password: 'long enough pw',
    });
    expect(invalid.json().code).toBe('validation_failed');
    expect((await postJson(h.app, '/api/v1/auth/verify-email', { token: 'good' })).statusCode).toBe(
      204,
    );
    expect(
      (await postJson(h.app, '/api/v1/auth/verify-email', { token: 'used' })).json().code,
    ).toBe('invalid_or_expired_link');
  });
}

function definePasswordResetAndCorsTests(h: AppHarness) {
  it('password reset request answers 202 with one neutral body, whatever happens upstream', async () => {
    const known = await postJson(h.app, REQUESTS, { email: 'a@example.test' });
    expect(known.statusCode).toBe(202);
    expect(known.json()).toEqual({ status: 'reset_requested' });
    h.oidc.failResetRequest = true;
    const down = await postJson(h.app, REQUESTS, { email: 'nobody@example.test' });
    expect(down.statusCode).toBe(202);
    expect(down.json()).toEqual({ status: 'reset_requested' });
    const bad = await postJson(h.app, REQUESTS, { email: 'not an address' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('validation_failed');
  });

  it('password reset request sends the browser address, never a client-supplied one', async () => {
    await h.make({ TRUST_PROXY: 'true' });
    await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/requests',
      payload: { email: 'a@example.test' },
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.7',
        'x-client-ip': '198.51.100.1',
      },
    });
    expect(h.oidc.resetRequests).toEqual([{ email: 'a@example.test', ip: '203.0.113.7' }]);
  });

  it('registration sends the browser address to identity; a client-written X-Forwarded-For cannot choose it', async () => {
    // as in the cluster: the proxies are one network, the client is the right-most address outside it
    await h.make({ TRUST_PROXY: PROXIES, NODE_ENV: 'production' });
    await registerVia(h.app, '203.0.113.66, 198.51.100.7');
    await registerVia(h.app, '192.0.2.200, 203.0.113.66, 198.51.100.7');
    expect(h.oidc.registerIps).toEqual(['203.0.113.66', '203.0.113.66']);
  });

  it('with a hop count the client is that many proxies from the socket, whatever she prepends', async () => {
    await h.make({ TRUST_PROXY: '2' });
    await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'a@example.test', password: 'long enough pw' },
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '192.0.2.200, 203.0.113.66, 198.51.100.7',
      },
    });
    expect(h.oidc.registerIps).toEqual(['203.0.113.66']);
  });

  it('password reset confirm maps identity answers to stable codes and needs no CSRF token', async () => {
    expect(
      (await postJson(h.app, CONFIRM, { token: 'good', newPassword: 'long enough pw' })).statusCode,
    ).toBe(204);
    const weak = await postJson(h.app, CONFIRM, { token: 'good', newPassword: 'short' });
    expect([weak.statusCode, weak.json().code]).toEqual([400, 'weak_password']);
    const used = await postJson(h.app, CONFIRM, { token: 'used', newPassword: 'long enough pw' });
    expect([used.statusCode, used.json().code]).toEqual([400, 'invalid_token']);
    expect(
      (await postJson(h.app, CONFIRM, { token: 'odd', newPassword: 'long enough pw' })).json().code,
    ).toBe('validation_failed');
    expect(
      (await postJson(h.app, CONFIRM, { token: 'down', newPassword: 'long enough pw' })).json()
        .code,
    ).toBe('upstream_error');
    expect((await postJson(h.app, CONFIRM, { token: '', newPassword: 'x' })).json().code).toBe(
      'validation_failed',
    );
  });

  it('allows cross-origin calls with the cookie only from the configured app origin', async () => {
    const good = await h.app.inject({
      method: 'OPTIONS',
      url: '/api/v1/me',
      headers: { origin: 'http://localhost:8082', 'access-control-request-method': 'GET' },
    });
    expect(good.statusCode).toBe(204);
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:8082');
    expect(good.headers['access-control-allow-credentials']).toBe('true');
    expect(good.headers['access-control-allow-headers']).toContain('x-csrf-token');

    const evil = await h.app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'http://evil.example' },
    });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    expect(evil.headers['access-control-allow-credentials']).toBeUndefined();
  });
}

function defineUnknownRouteTests(h: AppHarness) {
  it('unknown routes and malformed bodies return problem bodies', async () => {
    const nf = await h.app.inject({ method: 'GET', url: '/api/v1/nope' });
    expect(nf.statusCode).toBe(404);
    expect(nf.json().code).toBe('not_found');
    const bad = await h.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: '{not json',
      headers: { 'content-type': 'application/json' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('malformed_request');
  });
}

/** The proxies' network in the trust tests (a documentation range standing in for the cluster's pod network). */
const PROXIES = '198.51.100.0/24';

/** A registration that arrives through a proxy of PROXIES with this X-Forwarded-For (and a forged X-Client-Ip). */
const registerVia = (app: FastifyInstance, forwarded: string) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    remoteAddress: '198.51.100.9',
    payload: { email: 'a@example.test', password: 'long enough pw' },
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': forwarded,
      'x-client-ip': '192.0.2.1',
    },
  });

describe('BFF session and sign-in', () => {
  const h = new AppHarness();

  beforeEach(async () => {
    await h.make();
  });

  defineSignInTests(h);
  defineSessionBindingTests(h);
  defineCsrfAndExpiryTests(h);
  defineBearerAndRegistrationTests(h);
  definePasswordResetAndCorsTests(h);
  defineUnknownRouteTests(h);
});

describe('Redis session store (needs `pnpm infra:up`)', () => {
  const redis = new Redis('redis://:dev-redis@localhost:6379', {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });
  const store = new RedisSessionStore(redis, `bfftest:${randomUUID()}:`);
  afterAll(() => redis.disconnect());

  const session: Session = {
    id: 'sid-1',
    userId: 'u1',
    roles: ['TAX_USER'],
    accessToken: 'a',
    refreshToken: 'r',
    accessExpiresAt: 1,
    csrfToken: 'c',
    createdAt: 1,
    lastSeenAt: 1,
  };

  it('stores, reads and deletes a session, with an expiry', async () => {
    await redis.connect();
    await store.set(session, 30);
    expect(await store.get('sid-1')).toEqual(session);
    const ttl = await redis.ttl(`${(store as unknown as { prefix: string }).prefix}sess:sid-1`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(30);
    await store.delete('sid-1');
    expect(await store.get('sid-1')).toBeUndefined();
  });

  it('lists the live sessions of one person and forgets ended ones (sign out everywhere)', async () => {
    await store.set({ ...session, id: 'p1' }, 30);
    await store.set({ ...session, id: 'p2' }, 30);
    await store.set({ ...session, id: 'q1', userId: 'u2' }, 30);
    expect((await store.sessionsOf('u1')).map((s) => s.id).sort()).toEqual(['p1', 'p2']);
    await store.delete('p1');
    expect((await store.sessionsOf('u1')).map((s) => s.id)).toEqual(['p2']);
    // a session that ran out is skipped and dropped from the index
    await redis.del(`${(store as unknown as { prefix: string }).prefix}sess:p2`);
    expect(await store.sessionsOf('u1')).toEqual([]);
    expect(await redis.scard(`${(store as unknown as { prefix: string }).prefix}user:u1`)).toBe(0);
    expect((await store.sessionsOf('u2')).map((s) => s.id)).toEqual(['q1']);
    await store.delete('q1');
  });

  it('a login attempt can be taken exactly once', async () => {
    await store.putLogin('state-1', { verifier: 'v', createdAt: 1 }, 30);
    expect(await store.takeLogin('state-1')).toEqual({ verifier: 'v', createdAt: 1 });
    expect(await store.takeLogin('state-1')).toBeUndefined();
  });
});
