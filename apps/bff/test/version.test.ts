import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { type VersionClient, type VersionTarget } from '../src/clients/version.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import type { BuildInfo } from '../src/models/version.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { SystemVersionsService, ownBuildInfo } from '../src/services/systemVersions.js';
import { MemorySessionStore } from '../src/session.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };
const BUILT = '2026-12-01T10:00:00Z';

const own = (): BuildInfo => ({
  service: 'bff',
  version: '1.4.0',
  commit: 'aaa1111',
  builtAt: BUILT,
});
const build = (service: string, version = '1.4.0', commit = 'aaa1111'): BuildInfo => ({
  service,
  version,
  commit,
  builtAt: BUILT,
});

/** Answers from a table by service name; a name that is missing is unreachable. */
class FakeVersions implements VersionClient {
  constructor(private answers: Record<string, BuildInfo>) {}
  async fetch(target: VersionTarget) {
    return this.answers[target.name];
  }
}

const TARGETS: VersionTarget[] = ['filing-service', 'tax-engine', 'audit-service'].map((name) => ({
  name,
  baseUrl: `http://${name}.test`,
}));

describe('SystemVersionsService', () => {
  it('reports no drift when every service runs the same build', async () => {
    const client = new FakeVersions({
      'filing-service': build('filing-service'),
      'tax-engine': build('tax-engine'),
      'audit-service': build('audit-service'),
    });
    const res = await new SystemVersionsService(client, TARGETS, 'prod', own).collect();
    expect(res.environment).toBe('prod');
    expect(res.drift).toBe(false);
    expect(res.services.map((s) => s.service)).toEqual([
      'bff',
      'filing-service',
      'tax-engine',
      'audit-service',
    ]);
    expect(res.services.every((s) => s.status === 'up' && !s.drift)).toBe(true);
  });

  it('flags the service that differs from the most common build', async () => {
    const client = new FakeVersions({
      'filing-service': build('filing-service'),
      'tax-engine': build('tax-engine', '1.3.9', 'bbb2222'),
      'audit-service': build('audit-service'),
    });
    const res = await new SystemVersionsService(client, TARGETS, 'prod', own).collect();
    expect(res.drift).toBe(true);
    expect(res.services.filter((s) => s.drift).map((s) => s.service)).toEqual(['tax-engine']);
  });

  it('treats the same version on another commit as drift', async () => {
    const client = new FakeVersions({
      'filing-service': build('filing-service'),
      'tax-engine': build('tax-engine', '1.4.0', 'ccc3333'),
      'audit-service': build('audit-service'),
    });
    const res = await new SystemVersionsService(client, TARGETS, 'prod', own).collect();
    expect(res.drift).toBe(true);
  });

  it('lists an unreachable service without calling it drift', async () => {
    const client = new FakeVersions({
      'filing-service': build('filing-service'),
      'audit-service': build('audit-service'),
    });
    const res = await new SystemVersionsService(client, TARGETS, 'dev', own).collect();
    const engine = res.services.find((s) => s.service === 'tax-engine');
    expect(engine).toMatchObject({ status: 'unreachable', version: '', drift: false });
    expect(res.drift).toBe(false);
  });
});

describe('ownBuildInfo', () => {
  it('defaults to dev and unknown, and reads the environment otherwise', () => {
    expect(ownBuildInfo(loadConfig({}))).toEqual({
      service: 'bff',
      version: 'dev',
      commit: 'unknown',
      builtAt: 'unknown',
    });
    expect(
      ownBuildInfo(
        loadConfig({
          TAXFILLER_VERSION: '2.0.0',
          TAXFILLER_COMMIT: 'abc',
          TAXFILLER_BUILT_AT: BUILT,
        }),
      ),
    ).toEqual({ service: 'bff', version: '2.0.0', commit: 'abc', builtAt: BUILT });
  });
});

/** The sign-in `code` is the role list; the token carries it back (as in admin.test.ts). */
class FakeAdminOidc implements OidcClient {
  authorizeUrl(state: string) {
    return `http://identity.test/oauth2/authorize?state=${state}`;
  }
  async exchangeCode(code: string): Promise<TokenSet> {
    return { accessToken: `access-${code}`, refreshToken: 'refresh-1', expiresInSeconds: 600 };
  }
  async refresh(): Promise<TokenSet> {
    return { accessToken: 'access-ADMIN', refreshToken: 'refresh-2', expiresInSeconds: 600 };
  }
  async verifyAccessToken(token: string): Promise<Identity> {
    return { userId: 'admin-1', roles: token.slice('access-'.length).split('+') };
  }
  async register() {
    return { status: 500, body: undefined };
  }
  async verifyEmail() {
    return { status: 500, body: undefined };
  }
  async requestPasswordReset() {
    return { status: 500, body: undefined };
  }
  async confirmPasswordReset() {
    return { status: 500, body: undefined };
  }
}

let app: FastifyInstance;

async function make(withVersions = true) {
  const config = loadConfig({ LOG_LEVEL: 'silent' });
  const store = new MemorySessionStore();
  const client = new FakeVersions({
    'filing-service': build('filing-service'),
    'tax-engine': build('tax-engine', '1.3.9', 'bbb2222'),
  });
  const upstream = {} as never;
  app = await buildApp({
    config,
    store: new MemorySessionStore(),
    oidc: new FakeAdminOidc(),
    filing: {} as FilingClient,
    documents: {} as DocumentClient,
    buildInfo: own,
    admin: {
      sessions: new AdminSessionService(new FakeAdminOidc(), store, {
        idleSeconds: 900,
        maxMs: 28_800_000,
      }),
      proxy: new AdminProxyService(upstream, upstream, upstream),
      ...(withVersions
        ? {
            versions: new SystemVersionsService(client, TARGETS.slice(0, 2), 'staging', own),
          }
        : {}),
    },
  });
}

async function signIn(roles: string): Promise<string> {
  const login = await app.inject({
    method: 'GET',
    url: '/api/admin/auth/login',
    headers: ADMIN_HEADERS,
  });
  const state = login.cookies.find((c) => c.name === 'tf_admin_login')?.value as string;
  const callback = await app.inject({
    method: 'GET',
    url: `/api/admin/auth/callback?code=${encodeURIComponent(roles)}&state=${state}`,
    headers: { host: 'localhost:8088', cookie: `tf_admin_login=${state}` },
  });
  return `tf_admin=${callback.cookies.find((c) => c.name === 'tf_admin')?.value}`;
}

afterEach(async () => {
  await app?.close();
  app = undefined as never;
});

describe('GET /version', () => {
  it('answers without a session with the BFF build', async () => {
    await make();
    const res = await app.inject({ method: 'GET', url: '/version' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      service: 'bff',
      version: '1.4.0',
      commit: 'aaa1111',
      builtAt: BUILT,
    });
  });
});

describe('GET /api/admin/system/versions', () => {
  it('needs an admin session', async () => {
    await make();
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/system/versions',
      headers: ADMIN_HEADERS,
    });
    expect(res.statusCode).toBe(401);
  });

  it('lists the services and the drift for an ADMIN', async () => {
    await make();
    const cookie = await signIn('ADMIN');
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/system/versions',
      headers: { ...ADMIN_HEADERS, cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      environment: string;
      drift: boolean;
      services: { service: string; drift: boolean }[];
    };
    expect(body.environment).toBe('staging');
    expect(body.drift).toBe(true);
    expect(body.services.map((s) => s.service)).toEqual(['bff', 'filing-service', 'tax-engine']);
    expect(body.services.filter((s) => s.drift).length).toBe(1);
  });

  it.each(['SUPPORT', 'ANALYST'])('refuses %s with the staff role reason', async (role) => {
    await make();
    const cookie = await signIn(role);
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/system/versions',
      headers: { ...ADMIN_HEADERS, cookie },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'staff_role_required' });
  });

  it('does not exist when the BFF runs without the collector', async () => {
    await make(false);
    const cookie = await signIn('ADMIN');
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/system/versions',
      headers: { ...ADMIN_HEADERS, cookie },
    });
    expect(res.statusCode).toBe(404);
  });
});
