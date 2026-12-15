import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { type Config, loadConfig, sessionCookieName } from '../src/config.js';
import { type Identity, type OidcClient, OidcError, type TokenSet } from '../src/oidc.js';
import { MemorySessionStore, RedisSessionStore, type Session } from '../src/session.js';
import type {
  AnswerOptions,
  DocumentClient,
  FilingClient,
  UpstreamResponse,
} from '../src/upstream.js';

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
    if (this.failRefresh) throw new OidcError('invalid_grant', 400);
    return {
      accessToken: `access-refreshed-${this.refreshes}`,
      refreshToken: `refresh-${this.refreshes + 1}`,
      expiresInSeconds: 600,
    };
  }
  async verifyAccessToken(token: string): Promise<Identity> {
    if (!token.startsWith('access-')) throw new Error('bad token');
    // a code ending in `-sid` stands for a token carrying identity's session id
    return token.endsWith('-sid')
      ? { userId: 'user-1', roles: ['TAX_USER'], sid: `sid-of-${token}` }
      : { userId: 'user-1', roles: ['TAX_USER'] };
  }
  async register(email: string, password: string) {
    if (password.length < 10) return { status: 400, body: { code: 'weak_password' } };
    return { status: 202, body: { status: 'verification_sent', email } };
  }
  async verifyEmail(token: string) {
    return token === 'good' ? { status: 204, body: undefined } : { status: 400, body: {} };
  }
  resetRequests: { email: string; ip: string }[] = [];
  failResetRequest = false;
  async requestPasswordReset(email: string, ip: string) {
    this.resetRequests.push({ email, ip });
    if (this.failResetRequest) throw new Error('connection refused');
    return { status: 202, body: { status: 'reset_requested' } };
  }
  async confirmPasswordReset(token: string, newPassword: string) {
    if (token === 'good' && newPassword.length >= 10) return { status: 204, body: undefined };
    if (token === 'good') return { status: 400, body: { code: 'weak_password' } };
    if (token === 'odd') return { status: 400, body: {} };
    if (token === 'down') return { status: 503, body: undefined };
    return { status: 400, body: { code: 'invalid_token' } };
  }
}

/** Stands in for filing-service and records what the BFF sent it. */
class FakeFiling implements FilingClient {
  calls: { op: string; token: string; args: unknown[] }[] = [];
  next: UpstreamResponse = { status: 200, body: { ok: true } };
  private record(op: string, token: string, ...args: unknown[]) {
    this.calls.push({ op, token, args });
    return Promise.resolve(this.next);
  }
  createCase(token: string, taxYear: number) {
    return this.record('createCase', token, taxYear);
  }
  listCases(token: string) {
    return this.record('listCases', token);
  }
  interview(token: string, caseId: string, at?: string, view?: 'block') {
    return this.record('interview', token, caseId, at, ...(view ? [view] : []));
  }
  answer(token: string, caseId: string, key: string, value: unknown, options: AnswerOptions) {
    return this.record('answer', token, caseId, key, value, options);
  }
  getCase(token: string, caseId: string) {
    return this.record('getCase', token, caseId);
  }
  requiredDocuments(token: string, caseId: string) {
    return this.record('requiredDocuments', token, caseId);
  }
  caseDocuments(token: string, caseId: string) {
    return this.record('caseDocuments', token, caseId);
  }
  proposal(token: string, caseId: string, documentId: string) {
    return this.record('proposal', token, caseId, documentId);
  }
  confirm(
    token: string,
    caseId: string,
    documentId: string,
    fields: Record<string, unknown>,
    ifMatch: string | undefined,
  ) {
    return this.record('confirm', token, caseId, documentId, fields, ifMatch);
  }
  manual(token: string, caseId: string, documentId: string, body: unknown) {
    return this.record('manual', token, caseId, documentId, body);
  }
  documentFields(token: string, caseId: string, docType: string) {
    return this.record('documentFields', token, caseId, docType);
  }
  documentValues(token: string, caseId: string, documentId: string) {
    return this.record('documentValues', token, caseId, documentId);
  }
  removeDocument(token: string, caseId: string, documentId: string, ifMatch: string | undefined) {
    return this.record('removeDocument', token, caseId, documentId, ifMatch);
  }
}

/** Documents are covered in documents.test.ts; here the service just has to exist. */
const noDocuments: DocumentClient = {
  list: async () => ({ status: 200, body: { documents: [] } }),
  create: async () => ({ status: 201, body: {} }),
  complete: async () => ({ status: 202, body: {} }),
  get: async () => ({ status: 200, body: {} }),
  remove: async () => ({ status: 204, body: undefined }),
  pageImage: async () => ({ status: 404, body: undefined }),
};

function cookiesOf(res: { cookies: { name: string; value: string }[] }) {
  return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
}
function cookieHeader(jar: Record<string, string>) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function postJson(
  app: FastifyInstance,
  url: string,
  payload: object,
  headers: Record<string, string> = {},
) {
  return app.inject({
    method: 'POST',
    url,
    payload,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

const REQUESTS = '/api/v1/auth/password-reset/requests';
const CONFIRM = '/api/v1/auth/password-reset/confirm';

describe('BFF session and sign-in', () => {
  let config: Config;
  let store: MemorySessionStore;
  let oidc: FakeOidc;
  let filing: FakeFiling;
  let app: FastifyInstance;
  let clock: number;

  async function make(overrides: Record<string, string> = {}) {
    config = loadConfig({ LOG_LEVEL: 'silent', ...overrides });
    clock = 1_800_000_000_000;
    store = new MemorySessionStore(() => clock);
    oidc = new FakeOidc();
    filing = new FakeFiling();
    app = await buildApp({ config, store, oidc, filing, documents: noDocuments, now: () => clock });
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

  it("keeps identity's session id with the session, never in the browser", async () => {
    const { jar } = await signIn('c3-sid');
    const id = jar['tf_session']!;
    expect((await store.get(id))?.sid).toBe('sid-of-access-for-c3-sid');
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(me.body).not.toContain('sid-of');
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

  it('password reset request answers 202 with one neutral body, whatever happens upstream', async () => {
    const known = await postJson(app, REQUESTS, { email: 'a@example.test' });
    expect(known.statusCode).toBe(202);
    expect(known.json()).toEqual({ status: 'reset_requested' });
    oidc.failResetRequest = true;
    const down = await postJson(app, REQUESTS, { email: 'nobody@example.test' });
    expect(down.statusCode).toBe(202);
    expect(down.json()).toEqual({ status: 'reset_requested' });
    const bad = await postJson(app, REQUESTS, { email: 'not an address' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe('validation_failed');
  });

  it('password reset request sends the browser address, never a client-supplied one', async () => {
    await make({ TRUST_PROXY: 'true' });
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password-reset/requests',
      payload: { email: 'a@example.test' },
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.7',
        'x-client-ip': '198.51.100.1',
      },
    });
    expect(oidc.resetRequests).toEqual([{ email: 'a@example.test', ip: '203.0.113.7' }]);
  });

  it('password reset confirm maps identity answers to stable codes and needs no CSRF token', async () => {
    expect(
      (await postJson(app, CONFIRM, { token: 'good', newPassword: 'long enough pw' })).statusCode,
    ).toBe(204);
    const weak = await postJson(app, CONFIRM, { token: 'good', newPassword: 'short' });
    expect([weak.statusCode, weak.json().code]).toEqual([400, 'weak_password']);
    const used = await postJson(app, CONFIRM, { token: 'used', newPassword: 'long enough pw' });
    expect([used.statusCode, used.json().code]).toEqual([400, 'invalid_token']);
    expect(
      (await postJson(app, CONFIRM, { token: 'odd', newPassword: 'long enough pw' })).json().code,
    ).toBe('validation_failed');
    expect(
      (await postJson(app, CONFIRM, { token: 'down', newPassword: 'long enough pw' })).json().code,
    ).toBe('upstream_error');
    expect((await postJson(app, CONFIRM, { token: '', newPassword: 'x' })).json().code).toBe(
      'validation_failed',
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

  describe('cases and the questionnaire', () => {
    const CASE = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';

    async function signedIn() {
      const { jar } = await signIn();
      const csrf = (
        await app.inject({
          method: 'GET',
          url: '/api/v1/me',
          headers: { cookie: cookieHeader(jar) },
        })
      ).json().csrfToken as string;
      return { cookie: cookieHeader(jar), csrf };
    }

    it('needs a session', async () => {
      for (const [method, url] of [
        ['POST', '/api/v1/cases'],
        ['GET', '/api/v1/cases'],
        ['GET', `/api/v1/cases/${CASE}/interview`],
        ['PUT', `/api/v1/cases/${CASE}/answers/S1`],
      ] as const) {
        const res = await app.inject({ method, url, payload: {} });
        expect(res.statusCode, `${method} ${url}`).toBe(401);
      }
      expect(filing.calls).toHaveLength(0);
    });

    it("calls filing-service with the session's access token, which the browser never sees", async () => {
      const { cookie, csrf } = await signedIn();
      filing.next = { status: 200, body: { id: CASE, taxYear: 2026 } };
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/cases',
        payload: {},
        headers: { cookie, 'x-csrf-token': csrf },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().id).toBe(CASE);
      expect(filing.calls[0]).toMatchObject({
        op: 'createCase',
        token: 'access-for-c1',
        args: [2026],
      });
      expect(res.body).not.toContain('access-for');
    });

    it('creating a case and answering need the CSRF token', async () => {
      const { cookie } = await signedIn();
      const create = await app.inject({
        method: 'POST',
        url: '/api/v1/cases',
        payload: {},
        headers: { cookie },
      });
      expect(create.statusCode).toBe(403);
      const answer = await app.inject({
        method: 'PUT',
        url: `/api/v1/cases/${CASE}/answers/S1`,
        payload: { value: ['employed'] },
        headers: { cookie },
      });
      expect(answer.statusCode).toBe(403);
      expect(filing.calls).toHaveLength(0);
    });

    it('passes the answer, the key and If-Match through', async () => {
      const { cookie, csrf } = await signedIn();
      await app.inject({
        method: 'PUT',
        url: `/api/v1/cases/${CASE}/answers/S1`,
        payload: { value: ['employed', 'rent'] },
        headers: { cookie, 'x-csrf-token': csrf, 'if-match': '"3"' },
      });
      expect(filing.calls[0]!.args).toEqual([CASE, 'S1', ['employed', 'rent'], { ifMatch: '"3"' }]);
    });

    it('keeps client error codes and hides server errors', async () => {
      const { cookie, csrf } = await signedIn();
      const put = () =>
        app.inject({
          method: 'PUT',
          url: `/api/v1/cases/${CASE}/answers/S2`,
          payload: { value: 'maybe' },
          headers: { cookie, 'x-csrf-token': csrf },
        });
      filing.next = { status: 400, body: { code: 'not_an_option', detail: 'internal detail' } };
      const bad = await put();
      expect(bad.statusCode).toBe(400);
      expect(bad.json().code).toBe('not_an_option');
      expect(bad.body).not.toContain('internal detail');

      filing.next = { status: 409, body: { code: 'case_changed' } };
      expect((await put()).json().code).toBe('case_changed');

      filing.next = { status: 404, body: { code: 'case_not_found' } };
      expect((await put()).statusCode).toBe(404);

      filing.next = { status: 500, body: { trace: 'java.lang.NullPointerException at ...' } };
      const boom = await put();
      expect(boom.statusCode).toBe(502);
      expect(boom.json().code).toBe('upstream_error');
      expect(boom.body).not.toContain('NullPointer');

      // an internal 401 means our token was refused: not the user's fault, and not a sign-out
      filing.next = { status: 401, body: { code: 'invalid_token' } };
      expect((await put()).statusCode).toBe(502);
    });

    it('rejects malformed case ids and question keys before calling anything', async () => {
      const { cookie, csrf } = await signedIn();
      const a = await app.inject({
        method: 'GET',
        url: '/api/v1/cases/not-a-uuid/interview',
        headers: { cookie },
      });
      expect(a.statusCode).toBe(404);
      const b = await app.inject({
        method: 'PUT',
        url: `/api/v1/cases/${CASE}/answers/bad%20key`,
        payload: { value: 1 },
        headers: { cookie, 'x-csrf-token': csrf },
      });
      expect(b.statusCode).toBe(404);
      expect(filing.calls).toHaveLength(0);
    });

    it('works with a bearer token from the mobile app, passing that token on', async () => {
      await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview`,
        headers: { authorization: 'Bearer access-mobile' },
      });
      expect(filing.calls[0]).toMatchObject({ op: 'interview', token: 'access-mobile' });
    });

    it('forwards a valid at and drops an invalid one', async () => {
      const headers = { authorization: 'Bearer access-mobile' };
      await app.inject({ method: 'GET', url: `/api/v1/cases/${CASE}/interview?at=S2`, headers });
      await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview?at=${encodeURIComponent('../x y')}`,
        headers,
      });
      await app.inject({ method: 'GET', url: `/api/v1/cases/${CASE}/interview`, headers });
      expect(filing.calls.map((c) => c.args)).toEqual([
        [CASE, 'S2'],
        [CASE, undefined],
        [CASE, undefined],
      ]);
    });

    it('passes the outcome reason, the deciding question and the saved outcome through unchanged', async () => {
      const body = {
        case: {
          id: CASE,
          outcome: { key: 'abroad_pension', reason: 'handoff', questionKey: 'S6' },
        },
        step: {
          question: null,
          done: true,
          outcome: { key: 'abroad_pension', reason: 'handoff', needsReturn: true },
          outcomeQuestion: 'S6',
        },
        answers: {},
      };
      filing.next = { status: 200, body };
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview`,
        headers: { authorization: 'Bearer access-mobile' },
      });
      expect(res.json()).toEqual(body);
    });

    it('forwards view=block on the interview and on an answer, and drops other values', async () => {
      const headers = { authorization: 'Bearer access-mobile' };
      await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview?view=block&at=S2`,
        headers,
      });
      await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview?view=evil`,
        headers,
      });
      await app.inject({
        method: 'PUT',
        url: `/api/v1/cases/${CASE}/answers/S2?view=block`,
        headers,
        payload: { value: 'yes' },
      });
      await app.inject({
        method: 'PUT',
        url: `/api/v1/cases/${CASE}/answers/S2`,
        headers,
        payload: { value: 'yes' },
      });
      expect(filing.calls.map((c) => c.args)).toEqual([
        [CASE, 'S2', 'block'],
        [CASE, undefined],
        [CASE, 'S2', 'yes', { ifMatch: undefined, view: 'block' }],
        [CASE, 'S2', 'yes', { ifMatch: undefined }],
      ]);
    });

    it('passes the block page of the step through unchanged', async () => {
      const step = {
        question: { key: 'R2' },
        page: { block: 'rent', questions: [{ key: 'R1' }, { key: 'R2' }], values: { R1: '1' } },
      };
      filing.next = { status: 200, body: { step } };
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview?view=block`,
        headers: { authorization: 'Bearer access-mobile' },
      });
      expect(res.json().step).toEqual(step);
    });

    it('passes the guide lines of the question and the blocks through unchanged', async () => {
      const step = {
        question: { key: 'S1', guide: { bg: 'Ð—Ð´Ñ€Ð°Ð²ÐµÐ¹', en: 'Hello' } },
        blocks: [{ key: 'situation', state: 'current', guide: { bg: 'ÐŸÑŠÑ€Ð²Ð¾', en: 'First' } }],
      };
      filing.next = { status: 200, body: { step } };
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview`,
        headers: { authorization: 'Bearer access-mobile' },
      });
      expect(res.json().step).toEqual(step);
    });

    it('passes the outcome of the step through unchanged', async () => {
      const step = {
        question: null,
        done: true,
        outcome: {
          key: 'no_return_student',
          needsReturn: false,
          title: { bg: 'Ð¢', en: 'T' },
          text: { bg: 'Ð¢', en: 'T' },
          verify: true,
        },
      };
      filing.next = { status: 200, body: { step } };
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/cases/${CASE}/interview`,
        headers: { authorization: 'Bearer access-mobile' },
      });
      expect(res.json().step).toEqual(step);
    });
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
