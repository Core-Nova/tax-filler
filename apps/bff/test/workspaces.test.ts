import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { IdentityWorkspaceClient } from '../src/clients/workspaces.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { OidcClient, TokenSet } from '../src/oidc.js';
import { portalClaimsOf } from '../src/services/firmClaims.js';
import { WorkspaceService } from '../src/services/workspaces.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc as baseOidc, unusedDocs, unusedFiling } from './finishHarness.js';

const START = Date.parse('2026-12-01T10:00:00Z');
const FIRM = '3f2b8c1e-9d4a-4c55-8a10-5b7e2d9c6f01';
const OTHER = '4a1b8c1e-9d4a-4c55-8a10-5b7e2d9c6f02';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (claims: Record<string, unknown>) =>
  [b64({ alg: 'RS256' }), b64(claims), 'sig'].join('.');

class FakeIdentity implements IdentityWorkspaceClient {
  switched: { token: string; firmId: string }[] = [];
  list: UpstreamResponse = {
    status: 200,
    body: {
      items: [
        { firmId: FIRM, name: 'Firm A', roles: ['partner'], status: 'active', active: true },
        {
          firmId: OTHER,
          name: 'Client portal B',
          roles: ['contact'],
          status: 'active',
          active: false,
        },
        { firmId: 'gone', name: 'Old', roles: ['assistant'], status: 'inactive', active: false },
        { name: 'No id', roles: ['partner'], status: 'active', active: false, secret: 'x' },
      ],
    },
  };
  answer: UpstreamResponse | 'throw' = { status: 204, body: undefined };
  firms() {
    return Promise.resolve(this.list);
  }
  switchTo(token: string, firmId: string) {
    this.switched.push({ token, firmId });
    if (this.answer === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(this.answer);
  }
}

const config = loadConfig({ LOG_LEVEL: 'info' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };

let app: FastifyInstance;
let identity: FakeIdentity;
let store: MemorySessionStore;
let refreshes: string[];
let refreshFails: boolean;

beforeEach(async () => {
  refreshes = [];
  refreshFails = false;
  store = new MemorySessionStore(() => START);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: jwt({ sub: 'user-1' }),
      refreshToken: 'refresh-0',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  identity = new FakeIdentity();
  const oidc: OidcClient = {
    ...baseOidc,
    refresh: async (refreshToken): Promise<TokenSet> => {
      refreshes.push(refreshToken);
      if (refreshFails) throw new Error('invalid_grant');
      return {
        accessToken: jwt({ sub: 'user-1', ws: OTHER, ws_roles: ['contact'] }),
        refreshToken: 'refresh-1',
        expiresInSeconds: 600,
      };
    },
  };
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    workspaces: { workspaces: new WorkspaceService(identity) },
    logStream: new Writable({ write: (_c, _e, done) => done() }),
    now: () => START,
  });
});

const list = (h: Record<string, string> = headers) =>
  app.inject({ method: 'GET', url: '/api/v1/me/firms', headers: h });
const switchTo = (body: unknown = { firmId: OTHER }, h: Record<string, string> = headers) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/me/active-firm',
    headers: h,
    payload: body as object,
  });

describe('GET /api/v1/me/firms', () => {
  it('lists the active workspaces with their kind and keeps nothing else', async () => {
    const res = await list();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      items: [
        { firmId: FIRM, name: 'Firm A', kind: 'firm', active: true },
        { firmId: OTHER, name: 'Client portal B', kind: 'portal', active: false },
      ],
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('needs a sign-in and passes a failure of identity on', async () => {
    expect((await list({})).statusCode).toBe(401);
    identity.list = { status: 503, body: {} };
    expect((await list()).statusCode).toBe(502);
    identity.list = { status: 403, body: { code: 'permission_missing' } };
    const res = await list();
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('permission_missing');
  });
});

describe('POST /api/v1/me/active-firm', () => {
  it('switches, then renews the session so the token carries the other workspace', async () => {
    const res = await switchTo();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ firmId: OTHER, tokenRefreshed: true });
    expect(identity.switched).toEqual([{ token: jwt({ sub: 'user-1' }), firmId: OTHER }]);
    expect(refreshes).toEqual(['refresh-0']);
    const stored = await store.get('sess-1');
    expect(portalClaimsOf(stored!.accessToken)).toEqual({ accountId: 'user-1', firmId: OTHER });
  });

  it('keeps the switch when the renewal fails, and does not renew for a bearer caller', async () => {
    refreshFails = true;
    expect((await switchTo()).json()).toEqual({ firmId: OTHER, tokenRefreshed: false });
    refreshes = [];
    const res = await switchTo({ firmId: OTHER }, { authorization: 'Bearer access-1' });
    expect(res.json()).toEqual({ firmId: OTHER, tokenRefreshed: false });
    expect(refreshes).toEqual([]);
  });

  it('answers 404 firm_not_found as identity does, without renewing', async () => {
    identity.answer = { status: 404, body: { code: 'firm_not_found' } };
    const res = await switchTo();
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('firm_not_found');
    expect(refreshes).toEqual([]);
  });

  it('answers 502 when identity does not answer', async () => {
    identity.answer = 'throw';
    expect((await switchTo()).statusCode).toBe(502);
  });

  it('needs a sign-in, the CSRF header and a firm id', async () => {
    expect((await switchTo({ firmId: OTHER }, {})).statusCode).toBe(401);
    expect((await switchTo({ firmId: OTHER }, { cookie: headers.cookie })).statusCode).toBe(403);
    expect((await switchTo({})).statusCode).toBe(400);
    expect((await switchTo({ firmId: 'not-an-id' })).statusCode).toBe(400);
    expect((await switchTo({ firmId: OTHER, extra: 1 })).statusCode).toBe(400);
    expect(identity.switched).toHaveLength(0);
  });
});
