// Real answers of the admin API (`/api/admin`, fake identity and admin services) against contracts/openapi/bff.yaml
// (TP04d), problem details included.
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../../src/oidc.js';
import { AdminProxyService } from '../../src/services/adminProxy.js';
import { AdminSessionService } from '../../src/services/adminSession.js';
import { MemorySessionStore } from '../../src/session.js';
import type { DocumentClient, FilingClient } from '../../src/upstream.js';
import { OpenApiContract } from './openapi.js';

const ORIGIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ORIGIN };
const ADMIN_ID = '3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d';
const contract = new OpenApiContract('bff.yaml');
let app: FastifyInstance;

/** The sign-in `code` is the role list; the access token carries it back. */
const oidc: OidcClient = {
  authorizeUrl: (state) => `http://identity.test/oauth2/authorize?state=${state}`,
  exchangeCode: async (code): Promise<TokenSet> => ({
    accessToken: `access-${code}`,
    refreshToken: 'refresh-1',
    expiresInSeconds: 600,
  }),
  refresh: async () => {
    throw new Error('unused');
  },
  verifyAccessToken: async (token): Promise<Identity> => ({
    userId: ADMIN_ID,
    roles: token.slice('access-'.length).split('+'),
  }),
  register: async () => ({ status: 500, body: undefined }),
  verifyEmail: async () => ({ status: 500, body: undefined }),
  requestPasswordReset: async () => ({ status: 500, body: undefined }),
  confirmPasswordReset: async () => ({ status: 500, body: undefined }),
};

/** One fake for the three upstream admin APIs: flags answer a synthetic list, the rest 200 `{}`; `down` refuses. */
const upstream = {
  down: false,
  answer(body: unknown) {
    return this.down
      ? Promise.reject(new Error('connection refused'))
      : Promise.resolve({ status: 200, body });
  },
  list() {
    return this.answer({ environment: 'dev', revision: 1, flags: [] });
  },
  findUsers() {
    return this.answer({ users: [] });
  },
};

beforeEach(async () => {
  upstream.down = false;
  const store = new MemorySessionStore();
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
    store: new MemorySessionStore(),
    oidc,
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    admin: {
      sessions: new AdminSessionService(oidc, store, { idleSeconds: 900, maxMs: 28_800_000 }),
      proxy: new AdminProxyService(upstream as never, upstream as never, upstream as never),
    },
  });
});
afterEach(async () => app.close());

const cookieOf = (res: LightMyRequestResponse, name: string) =>
  res.cookies.find((c) => c.name === name)?.value ?? '';

/** Signs in with the roles as the browser would and returns the admin cookie header. */
async function signIn(roles: string) {
  const login = await app.inject({
    method: 'GET',
    url: '/api/admin/auth/login',
    headers: ADMIN_HEADERS,
  });
  const state = cookieOf(login, 'tf_admin_login');
  const callback = await app.inject({
    method: 'GET',
    url: `/api/admin/auth/callback?code=${encodeURIComponent(roles)}&state=${state}`,
    headers: { host: 'localhost:8088', cookie: `tf_admin_login=${state}` },
  });
  expect(callback.statusCode).toBe(302);
  return `tf_admin=${cookieOf(callback, 'tf_admin')}`;
}

const get = (url: string, cookie?: string) =>
  app.inject({ method: 'GET', url, headers: { ...ADMIN_HEADERS, ...(cookie ? { cookie } : {}) } });

describe('admin API answers fit bff.yaml', () => {
  it('the signed-in admin and the flag list', async () => {
    const cookie = await signIn('ADMIN');
    contract.check('get', '/api/admin/me', await get('/api/admin/me', cookie));
    contract.check('get', '/api/admin/flags', await get('/api/admin/flags', cookie));
  });

  it('problem details: no session, a role that may not, an upstream that is down', async () => {
    contract.check('get', '/api/admin/me', await get('/api/admin/me'));
    const analyst = await signIn('ANALYST');
    contract.check('get', '/api/admin/flags', await get('/api/admin/flags', analyst));
    const admin = await signIn('ADMIN');
    upstream.down = true;
    contract.check('get', '/api/admin/flags', await get('/api/admin/flags', admin));
  });

  it('a request that does not come from the admin origin is a plain 404 problem', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/admin/me' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });
});
