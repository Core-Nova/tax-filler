// V48: deletions of firms and client groups in the admin panel, read only, for the holders of `admin.users.read`.
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AdminFirmErasuresClient } from '../src/clients/adminFirmErasures.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AdminFirmErasuresService } from '../src/services/adminFirmErasures.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { OpenApiContract } from './contract/openapi.js';
import { oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const NOW = Date.parse('2026-12-21T10:00:00Z');
const HEADERS = { host: 'localhost:8088', origin: 'http://localhost:8088' };
const ID = '33333333-3333-4333-8333-333333333333';
const contract = new OpenApiContract('bff.yaml');

class FakeIdentity implements AdminFirmErasuresClient {
  calls: { token: string; args: unknown[] }[] = [];
  answer: UpstreamResponse = { status: 200, body: { items: [] } };

  list(token: string, status: string | undefined) {
    this.calls.push({ token, args: ['list', status] });
    return Promise.resolve(this.answer);
  }
  get(token: string, id: string) {
    this.calls.push({ token, args: ['get', id] });
    return Promise.resolve(this.answer);
  }
}

const staffOidc: OidcClient = {
  ...oidc,
  authorizeUrl: (state: string) => `http://identity.test/authorize?state=${state}`,
  exchangeCode: (code: string): Promise<TokenSet> =>
    Promise.resolve({ accessToken: `access-${code}`, refreshToken: 'r', expiresInSeconds: 7200 }),
  verifyAccessToken: (token: string): Promise<Identity> => {
    const [roles = '', user = ''] = token.slice('access-'.length).split(':');
    return Promise.resolve({ userId: user, roles: roles.split('+') });
  },
};

let app: FastifyInstance;
let identity: FakeIdentity;
const now = () => NOW;
const unused = {} as never;

beforeEach(async () => {
  identity = new FakeIdentity();
  app = await buildApp({
    config: loadConfig({ LOG_LEVEL: 'silent' }),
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
      erasures: new AdminFirmErasuresService(identity),
    },
    now,
  });
});

afterEach(async () => app.close());

const jar = (res: { cookies: { name: string; value: string }[] }) =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

async function signIn(code: string): Promise<string> {
  const login = await app.inject({ method: 'GET', url: '/api/admin/auth/login', headers: HEADERS });
  const state = jar(login)['tf_admin_login'] as string;
  const callback = await app.inject({
    method: 'GET',
    url: `/api/admin/auth/callback?code=${encodeURIComponent(code)}&state=${state}`,
    headers: { host: 'localhost:8088', cookie: `tf_admin_login=${state}` },
  });
  return `tf_admin=${jar(callback)['tf_admin'] ?? ''}`;
}

const read = async (code: string, url: string) =>
  app.inject({ method: 'GET', url, headers: { ...HEADERS, cookie: await signIn(code) } });

describe('admin firm erasures (V48)', () => {
  it.each(['ADMIN:admin-1', 'SUPPORT:support-1'])('lists and reads one for %s', async (code) => {
    const listed = await read(code, '/api/admin/firm-erasures?status=waiting');
    expect(listed.statusCode).toBe(200);
    contract.check('GET', '/api/admin/firm-erasures', listed);
    expect((await read(code, `/api/admin/firm-erasures/${ID}`)).statusCode).toBe(200);
    expect(identity.calls).toEqual([
      { token: `access-${code}`, args: ['list', 'waiting'] },
      { token: `access-${code}`, args: ['get', ID] },
    ]);
  });

  it('refuses an analyst before identity is called', async () => {
    const res = await read('ANALYST:analyst-1', '/api/admin/firm-erasures');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'staff_role_required' });
    expect(identity.calls).toHaveLength(0);
  });

  it('refuses an unknown status, field or id', async () => {
    for (const url of [
      '/api/admin/firm-erasures?status=deleted',
      '/api/admin/firm-erasures?firmId=1',
      '/api/admin/firm-erasures/all',
    ]) {
      expect((await read('ADMIN:admin-1', url)).statusCode).toBe(400);
    }
    expect(identity.calls).toHaveLength(0);
  });

  it('relays an unknown request and needs a session', async () => {
    identity.answer = { status: 404, body: { code: 'erasure_not_found' } };
    const res = await read('ADMIN:admin-1', `/api/admin/firm-erasures/${ID}`);
    expect(res.json()).toMatchObject({ code: 'erasure_not_found' });
    const anonymous = await app.inject({
      method: 'GET',
      url: '/api/admin/firm-erasures',
      headers: HEADERS,
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it('has no route that starts or cancels anything', async () => {
    const cookie = await signIn('ADMIN:admin-1');
    for (const url of ['/api/admin/firm-erasures', `/api/admin/firm-erasures/${ID}/cancellation`]) {
      const res = await app.inject({ method: 'POST', url, headers: { ...HEADERS, cookie } });
      expect([403, 404]).toContain(res.statusCode);
    }
    expect(identity.calls).toHaveLength(0);
  });
});
