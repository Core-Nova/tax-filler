// CY07: the pack registry in the admin panel. The BFF forwards to tax-engine with the admin's own token after its own
// role check (ADMIN); the four eyes are tax-engine's, mirrored here by a fake with the same rules.
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type {
  AdminPacksClient,
  PackDecision,
  PackStatusChange,
  PublishReleased,
  PublishUpload,
} from '../src/clients/adminPacks.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AdminPacksService } from '../src/services/adminPacks.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const NOW = Date.parse('2026-12-17T10:00:00Z');
const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };
const PACK = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f';

const staffOf = (token: string) => token.split(':')[1] ?? '';
const reply = (status: number, body?: unknown): Promise<UpstreamResponse> =>
  Promise.resolve({ status, body });

interface Change {
  id: string;
  packId: string;
  toStatus: string;
  requestedBy: string;
  state: string;
  decidedBy: string | null;
}

/** tax-engine's registry in miniature: a pending change per request, approval only by another admin. */
class FakeEngine implements AdminPacksClient {
  changes = new Map<string, Change>();
  calls: { op: string; token: string; body?: unknown }[] = [];
  private seq = 0;

  private add(token: string, toStatus: string, packId = PACK) {
    this.seq += 1;
    const change: Change = {
      id: `00000000-0000-4000-8000-00000000000${this.seq}`,
      packId,
      toStatus,
      requestedBy: staffOf(token),
      state: 'pending',
      decidedBy: null,
    };
    this.changes.set(change.id, change);
    return reply(201, change);
  }
  registry(token: string) {
    this.calls.push({ op: 'registry', token });
    return reply(200, { packs: [], changes: [...this.changes.values()], released: [] });
  }
  publishReleased(token: string, body: PublishReleased) {
    this.calls.push({ op: 'releases', token, body });
    return this.add(token, 'open');
  }
  publishUpload(token: string, body: PublishUpload) {
    this.calls.push({ op: 'uploads', token, body });
    return this.add(token, 'open');
  }
  requestStatus(token: string, packId: string, body: PackStatusChange) {
    this.calls.push({ op: 'status', token, body });
    return this.add(token, body.status, packId);
  }
  decide(token: string, changeId: string, decision: PackDecision) {
    this.calls.push({ op: decision, token });
    const change = this.changes.get(changeId);
    if (!change) return reply(404, { code: 'pack_change_not_found' });
    if (change.state !== 'pending') return reply(409, { code: 'pack_change_not_pending' });
    if (decision === 'approve' && change.requestedBy === staffOf(token)) {
      return reply(403, { code: 'second_admin_required' });
    }
    change.state = decision === 'approve' ? 'approved' : 'rejected';
    change.decidedBy = staffOf(token);
    return reply(200, change);
  }
}

/** The sign-in `code` is `<ROLES>:<user>` ("ADMIN:admin-1"). */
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
let engine: FakeEngine;
const now = () => NOW;
const unused = {} as never;

beforeEach(async () => {
  engine = new FakeEngine();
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
      packs: new AdminPacksService(engine),
    },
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

const released = { country: 'BG', taxYear: 2026, packVersion: '2026.0.15' };

describe('admin pack registry (CY07)', () => {
  it('forwards the registry and a publication with the admin’s own token', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const list = await call(admin, 'GET', '/api/admin/packs');
    expect(list.statusCode).toBe(200);
    const published = await call(admin, 'POST', '/api/admin/packs/releases', released);
    expect(published.statusCode).toBe(201);
    expect(published.json()).toMatchObject({ state: 'pending', requestedBy: 'admin-1' });
    expect(engine.calls.map((c) => [c.op, c.token])).toEqual([
      ['registry', 'access-ADMIN:admin-1'],
      ['releases', 'access-ADMIN:admin-1'],
    ]);
    expect(engine.calls[1]?.body).toEqual(released);
  });

  it('needs a second admin to approve; the requester may withdraw', async () => {
    const first = await signIn('ADMIN:admin-1');
    const second = await signIn('ADMIN:admin-2');
    const change = (await call(first, 'POST', '/api/admin/packs/releases', released)).json() as {
      id: string;
    };
    const own = await call(first, 'POST', `/api/admin/packs/changes/${change.id}/approve`);
    expect(own.statusCode).toBe(403);
    expect(own.json()).toMatchObject({ code: 'second_admin_required' });
    const approved = await call(second, 'POST', `/api/admin/packs/changes/${change.id}/approve`);
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toMatchObject({ state: 'approved', decidedBy: 'admin-2' });

    const status = await call(first, 'POST', `/api/admin/packs/${PACK}/status`, {
      status: 'closed',
    });
    expect(status.statusCode).toBe(201);
    const withdrawn = await call(
      first,
      'POST',
      `/api/admin/packs/changes/${(status.json() as { id: string }).id}/reject`,
    );
    expect(withdrawn.json()).toMatchObject({ state: 'rejected', decidedBy: 'admin-1' });
  });

  it('refuses other staff roles before calling tax-engine', async () => {
    const support = await signIn('SUPPORT:support-1');
    const list = await call(support, 'GET', '/api/admin/packs');
    expect(list.statusCode).toBe(403);
    expect(list.json()).toMatchObject({ code: 'staff_role_required' });
    const publish = await call(support, 'POST', '/api/admin/packs/releases', released);
    expect(publish.statusCode).toBe(403);
    expect(engine.calls).toEqual([]);
  });

  it('checks the CSRF token and the bodies before forwarding', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const noCsrf = await call(admin, 'POST', '/api/admin/packs/releases', released, false);
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json()).toMatchObject({ code: 'csrf_token_invalid' });
    const bad = [
      ['/api/admin/packs/releases', { ...released, country: 'BGR' }],
      ['/api/admin/packs/releases', { ...released, extra: true }],
      ['/api/admin/packs/uploads', { bundle: 'not base64!' }],
      [`/api/admin/packs/${PACK}/status`, { status: 'sideways' }],
      ['/api/admin/packs/not-a-uuid/status', { status: 'closed' }],
      [`/api/admin/packs/${PACK}/status`, { status: 'open', opensAt: 'tomorrow' }],
    ] as const;
    for (const [url, payload] of bad) {
      const res = await call(admin, 'POST', url, payload);
      expect(res.statusCode, url).toBe(400);
    }
    const decision = await call(admin, 'POST', `/api/admin/packs/changes/${PACK}/publish`);
    expect(decision.statusCode).toBe(400);
    expect(engine.calls).toEqual([]);
  });

  it('accepts an upload larger than the usual body limit, up to the bundle size', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const bundle = 'A'.repeat(1_040_000);
    const upload = await call(admin, 'POST', '/api/admin/packs/uploads', { bundle });
    expect(upload.statusCode).toBe(201);
    const tooBig = await call(admin, 'POST', '/api/admin/packs/uploads', {
      bundle: 'A'.repeat(1_100_000),
    });
    expect(tooBig.statusCode).toBeGreaterThanOrEqual(400);
    expect(engine.calls.map((c) => c.op)).toEqual(['uploads']);
  });
});
