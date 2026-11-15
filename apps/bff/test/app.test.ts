import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { type Config, loadConfig, sessionCookieName } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { MemorySessionStore, RedisSessionStore, type Session } from '../src/session.js';

/** Stands in for identity-service. The real one is exercised by scripts/smoke-bff.mjs. */
class FakeOidc implements OidcClient {
  exchanges: { code: string; verifier: string }[] = [];
  refreshes = 0;
  failRefresh = false;
  authorizeUrl(state: string, challenge: string) {
    return `http://identity.test/oauth2/authorize?state=${state}&code_challenge=${challenge}`;
  }
  async exchangeCode(code: string, verifier: string): Promise<TokenSet> {
    this.exchanges.push({ code, verifier });
    if (code === 'bad') throw new Error('invalid_grant');
    return { accessToken: `access-for-${code}`, refreshToken: 'refresh-1', expiresInSeconds: 600 };
  }
  async refresh(): Promise<TokenSet> {
    this.refreshes += 1;
    if (this.failRefresh) throw new Error('invalid_grant');
    return {
      accessToken: `access-refreshed-${this.refreshes}`,
      refreshToken: `refresh-${this.refreshes + 1}`,
      expiresInSeconds: 600,
    };
  }
  async verifyAccessToken(token: string): Promise<Identity> {
    if (!token.startsWith('access-')) throw new Error('bad token');
    return { userId: 'user-1', roles: ['TAX_USER'] };
  }
  async register(email: string, password: string) {
    if (password.length < 10) return { status: 400, body: { code: 'weak_password' } };
    return { status: 202, body: { status: 'verification_sent', email } };
  }
  async verifyEmail(token: string) {
    return token === 'good' ? { status: 204, body: undefined } : { status: 400, body: {} };
  }
}

function cookiesOf(res: { cookies: { name: string; value: string }[] }) {
  return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
}
function cookieHeader(jar: Record<string, string>) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

describe('BFF session and sign-in', () => {
  let config: Config;
  let store: MemorySessionStore;
  let oidc: FakeOidc;
  let app: FastifyInstance;
  let clock: number;

  async function make(overrides: Record<string, string> = {}) {
    config = loadConfig({ LOG_LEVEL: 'silent', ...overrides });
    clock = 1_800_000_000_000;
    store = new MemorySessionStore(() => clock);
    oidc = new FakeOidc();
    app = await buildApp({ config, store, oidc, now: () => clock });
  }

  /** Runs login + callback and returns the browser's cookie jar. */
  async function signIn(code = 'c1', jar: Record<string, string> = {}) {
    const login = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/login',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(login.statusCode).toBe(302);
    Object.assign(jar, cookiesOf(login));
    const state = new URL(login.headers.location as string).searchParams.get('state')!;
    const cb = await app.inject({
      method: 'GET',
      url: `/api/v1/auth/callback?code=${code}&state=${state}`,
      headers: { cookie: cookieHeader(jar) },
    });
    Object.assign(jar, cookiesOf(cb));
    return { jar, cb, state };
  }

  beforeEach(async () => {
    await make();
  });

  it('answers health without a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('refuses /me without a session, with a problem body', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/me' });
    expect(res.statusCode).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json().code).toBe('unauthenticated');
  });

  it('login redirects to identity with state and a PKCE challenge, and binds the browser', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/login' });
    const location = new URL(res.headers.location as string);
    expect(location.searchParams.get('state')).toBeTruthy();
    expect(location.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const c = res.cookies.find((x) => x.name === 'tf_login')!;
    expect(c.httpOnly).toBe(true);
    expect(c.path).toBe('/api/v1/auth');
  });

  it('callback creates a session cookie that scripts cannot read', async () => {
    const { cb } = await signIn();
    expect(cb.statusCode).toBe(302);
    expect(cb.headers.location).toBe(config.APP_URL);
    const c = cb.cookies.find((x) => x.name === 'tf_session')!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe('Lax');
    expect(c.path).toBe('/');
    expect(c.domain).toBeUndefined();
    // the cookie holds a random id, never a token
    expect(c.value).not.toContain('access-');
    expect(c.value.length).toBeGreaterThanOrEqual(43);
    expect(oidc.exchanges[0]!.verifier.length).toBeGreaterThanOrEqual(43);
  });

  it('uses the __Host- prefix and Secure when TLS is on', async () => {
    await make({ COOKIE_SECURE: 'true' });
    expect(sessionCookieName(config)).toBe('__Host-tf_session');
    const { cb } = await signIn();
    const c = cb.cookies.find((x) => x.name === '__Host-tf_session')!;
    expect(c.secure).toBe(true);
    expect(c.httpOnly).toBe(true);
    expect(c.path).toBe('/');
    expect(c.domain).toBeUndefined();
  });

  it('/me returns the user and roles but never the tokens', async () => {
    const { jar } = await signIn();
    const res = await app.inject({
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

  it('rejects a callback whose state does not match this browser', async () => {
    const login = await app.inject({ method: 'GET', url: '/api/v1/auth/login' });
    const jar = cookiesOf(login);
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/callback?code=c1&state=forged-state',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('login_state_invalid');
    // and without the binding cookie at all
    const state = new URL(login.headers.location as string).searchParams.get('state');
    const res2 = await app.inject({
      method: 'GET',
      url: `/api/v1/auth/callback?code=c1&state=${state}`,
    });
    expect(res2.statusCode).toBe(400);
    expect(oidc.exchanges).toHaveLength(0);
  });

  it('a state value works only once', async () => {
    const { jar, state } = await signIn();
    const replay = await app.inject({
      method: 'GET',
      url: `/api/v1/auth/callback?code=c2&state=${state}`,
      headers: { cookie: cookieHeader({ ...jar, tf_login: state }) },
    });
    expect(replay.statusCode).toBe(400);
  });

  it('a failed code exchange creates no session', async () => {
    const { cb } = await signIn('bad');
    expect(cb.statusCode).toBe(400);
    expect(cb.json().code).toBe('login_failed');
    expect(store.size()).toBe(0);
  });

  it('issues a new session id at every sign-in and drops the old one (no fixation)', async () => {
    const first = await signIn('c1');
    const oldId = first.jar['tf_session']!;
    const second = await signIn('c2', first.jar);
    const newId = second.jar['tf_session']!;
    expect(newId).not.toBe(oldId);
    expect(await store.get(oldId)).toBeUndefined();
    // a planted id is ignored
    const planted = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: 'tf_session=attacker-chosen-id' },
    });
    expect(planted.statusCode).toBe(401);
  });

  it('changing requests need the CSRF token; reads do not', async () => {
    const { jar } = await signIn();
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    const csrf = me.json().csrfToken as string;

    const without = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(without.statusCode).toBe(403);
    expect(without.json().code).toBe('csrf_token_invalid');

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar), 'x-csrf-token': 'x'.repeat(csrf.length) },
    });
    expect(wrong.statusCode).toBe(403);

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar), 'x-csrf-token': csrf },
    });
    expect(ok.statusCode).toBe(204);
  });

  it('logout ends the session on the server, not only in the browser', async () => {
    const { jar } = await signIn();
    const csrf = (
      await app.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie: cookieHeader(jar) } })
    ).json().csrfToken;
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieHeader(jar), 'x-csrf-token': csrf },
    });
    // replaying the old cookie no longer works
    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(after.statusCode).toBe(401);
  });

  it('expires after the idle time and after the maximum lifetime', async () => {
    const { jar } = await signIn();
    clock += (config.SESSION_IDLE_MINUTES * 60 + 1) * 1000;
    const idle = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(idle.statusCode).toBe(401);

    const again = await signIn('c3');
    // keep it active every ten minutes, past the absolute limit
    const steps = (config.SESSION_MAX_HOURS * 60) / 10 + 1;
    let last = 200;
    for (let i = 0; i < steps; i += 1) {
      clock += 10 * 60 * 1000;
      last = (
        await app.inject({
          method: 'GET',
          url: '/api/v1/me',
          headers: { cookie: cookieHeader(again.jar) },
        })
      ).statusCode;
    }
    expect(last).toBe(401);
  });

  it('refreshes the access token before it expires and ends the session if refresh fails', async () => {
    const { jar } = await signIn();
    clock += 9.5 * 60 * 1000; // 30 seconds before the access token expires
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(res.statusCode).toBe(200);
    expect(oidc.refreshes).toBe(1);
    const stored = (await store.get(jar['tf_session']!)) as Session;
    expect(stored.accessToken).toBe('access-refreshed-1');
    expect(stored.refreshToken).toBe('refresh-2'); // rotated

    oidc.failRefresh = true;
    clock += 9.5 * 60 * 1000;
    const dead = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(dead.statusCode).toBe(401);
    expect(await store.get(jar['tf_session']!)).toBeUndefined();
  });

  it('accepts a bearer token from the mobile app and refuses a bad one', async () => {
    const ok = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().via).toBe('bearer');
    expect(ok.json().csrfToken).toBeUndefined();
    const bad = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { authorization: 'Bearer nonsense' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().code).toBe('invalid_token');
  });

  it('registration and email verification pass through with stable codes', async () => {
    const post = (url: string, payload: object) =>
      app.inject({ method: 'POST', url, payload, headers: { 'content-type': 'application/json' } });
    expect(
      (await post('/api/v1/auth/register', { email: 'a@example.test', password: 'long enough pw' }))
        .statusCode,
    ).toBe(202);
    const weak = await post('/api/v1/auth/register', {
      email: 'a@example.test',
      password: 'short',
    });
    expect(weak.statusCode).toBe(400);
    expect(weak.json().code).toBe('weak_password');
    const invalid = await post('/api/v1/auth/register', {
      email: 'nope',
      password: 'long enough pw',
    });
    expect(invalid.json().code).toBe('validation_failed');
    expect((await post('/api/v1/auth/verify-email', { token: 'good' })).statusCode).toBe(204);
    expect((await post('/api/v1/auth/verify-email', { token: 'used' })).json().code).toBe(
      'invalid_or_expired_link',
    );
  });

  it('allows cross-origin calls with the cookie only from the configured app origin', async () => {
    const good = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/me',
      headers: { origin: 'http://localhost:8082', 'access-control-request-method': 'GET' },
    });
    expect(good.statusCode).toBe(204);
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:8082');
    expect(good.headers['access-control-allow-credentials']).toBe('true');
    expect(good.headers['access-control-allow-headers']).toContain('x-csrf-token');

    const evil = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'http://evil.example' },
    });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    expect(evil.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('unknown routes and malformed bodies return problem bodies', async () => {
    const nf = await app.inject({ method: 'GET', url: '/api/v1/nope' });
    expect(nf.statusCode).toBe(404);
    expect(nf.json().code).toBe('not_found');
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: '{not json',
      headers: { 'content-type': 'application/json' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('malformed_request');
  });
});

describe('Redis session store (needs `pnpm infra:up`)', () => {
  const redis = new Redis('redis://:dev-redis@localhost:6379', {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });
  const store = new RedisSessionStore(redis, `bfftest:${Date.now()}:`);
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

  it('a login attempt can be taken exactly once', async () => {
    await store.putLogin('state-1', { verifier: 'v', createdAt: 1 }, 30);
    expect(await store.takeLogin('state-1')).toEqual({ verifier: 'v', createdAt: 1 });
    expect(await store.takeLogin('state-1')).toBeUndefined();
  });
});
