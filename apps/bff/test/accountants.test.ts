import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AccountantClient, AccountantDecision } from '../src/clients/accountants.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AccountantProfileService, AdminAccountantService } from '../src/services/accountants.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const CLOCK = Date.parse('2026-12-15T10:00:00Z');
const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };
const TARGET = '5b0c7a52-3f1e-4d2a-9b8c-1a2b3c4d5e6f';

/** Records what reached identity and answers `next` (or throws when `down`). */
class FakeAccountants implements AccountantClient {
  calls: { op: string; token: string; args: unknown[] }[] = [];
  next: UpstreamResponse = { status: 200, body: { status: 'pending' } };
  down = false;
  private record(op: string, token: string, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, token, args });
    return this.down ? Promise.reject(new Error('connection refused')) : Promise.resolve(this.next);
  }
  myProfile(token: string) {
    return this.record('profile.get', token);
  }
  submitProfile(token: string, body: unknown) {
    return this.record('profile.submit', token, body);
  }
  myAcceptances(token: string) {
    return this.record('acceptances.get', token);
  }
  accept(token: string, body: unknown) {
    return this.record('acceptances.accept', token, body);
  }
  myTier(token: string) {
    return this.record('tier.get', token);
  }
  upgradeTier(token: string, body: unknown) {
    return this.record('tier.upgrade', token, body);
  }
  downgradeTier(token: string) {
    return this.record('tier.downgrade', token);
  }
  queue(token: string, status: string | undefined) {
    return this.record('queue', token, status);
  }
  decide(token: string, userId: string, decision: AccountantDecision, reason: string | undefined) {
    return this.record('decide', token, userId, decision, reason);
  }
}

/** The admin sign-in `code` is the role list ("ADMIN" or "SUPPORT"); the token carries it back. */
const adminOidc: OidcClient = {
  ...oidc,
  authorizeUrl: (state: string) =>
    `http://identity.test/oauth2/authorize?client_id=taxfiller-admin&state=${state}`,
  exchangeCode: async (code: string): Promise<TokenSet> => ({
    accessToken: `access-${code}`,
    refreshToken: 'refresh-1',
    expiresInSeconds: 600,
  }),
  verifyAccessToken: async (token: string): Promise<Identity> => ({
    userId: 'admin-1',
    roles: token.slice('access-'.length).split('+'),
  }),
};

let app: FastifyInstance;
let identity: FakeAccountants;
let lines: string[];
const config = loadConfig({ LOG_LEVEL: 'info' });
const userHeaders = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };

beforeEach(async () => {
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  const store = new MemorySessionStore(() => CLOCK);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: 'access-session',
      refreshToken: 'r',
      accessExpiresAt: CLOCK + 600_000,
      csrfToken: CSRF,
      createdAt: CLOCK,
      lastSeenAt: CLOCK,
    },
    1800,
  );
  identity = new FakeAccountants();
  const unused = {} as never;
  app = await buildApp({
    config,
    store,
    oidc: adminOidc,
    filing: unusedFiling,
    documents: unusedDocs,
    accountantProfile: new AccountantProfileService(identity),
    admin: {
      sessions: new AdminSessionService(adminOidc, new MemorySessionStore(), {
        idleSeconds: 900,
        maxMs: 28_800_000,
      }),
      proxy: new AdminProxyService(unused, unused, unused),
      accountants: new AdminAccountantService(identity),
    },
    logStream,
    now: () => CLOCK,
  });
});

afterEach(async () => {
  await app.close();
});

function jar(res: { cookies: { name: string; value: string }[] }) {
  return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
}

/** Signs in to the admin panel as the browser would; returns cookie and CSRF token. */
async function adminSignIn(roles: string) {
  const login = await app.inject({
    method: 'GET',
    url: '/api/admin/auth/login',
    headers: ADMIN_HEADERS,
  });
  const state = jar(login)['tf_admin_login'] as string;
  const callback = await app.inject({
    method: 'GET',
    url: `/api/admin/auth/callback?code=${roles}&state=${state}`,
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

function adminCall(
  who: { cookie: string; csrf: string },
  method: 'GET' | 'POST',
  url: string,
  payload?: object,
  csrf = true,
) {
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

function postProfile(payload: object, headers: Record<string, string> = userHeaders) {
  return app.inject({ method: 'POST', url: '/api/v1/accountant/profile', headers, payload });
}

describe('accountant profile (taxpayer)', () => {
  it('needs a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/accountant/profile' });
    expect(res.statusCode).toBe(401);
    expect(identity.calls).toEqual([]);
  });

  it('reads the profile with the person own token and passes a 404 on', async () => {
    identity.next = { status: 404, body: { code: 'accountant_profile_not_found' } };
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/accountant/profile',
      headers: userHeaders,
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('accountant_profile_not_found');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(identity.calls).toEqual([{ op: 'profile.get', token: 'access-session', args: [] }]);
  });

  it('submits a trimmed application, an empty number as none, and logs none of it', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/accountant/profile',
      headers: userHeaders,
      payload: { displayName: '  Name-marker  ', registrationNumber: '   ' },
    });
    expect(res.statusCode).toBe(200);
    expect(identity.calls[0]?.args).toEqual([
      { displayName: 'Name-marker', registrationNumber: null },
    ]);
    expect(lines.join('')).not.toContain('Name-marker');
  });

  it('refuses a missing name, unknown fields and a request without the CSRF token', async () => {
    expect((await postProfile({ displayName: '' })).statusCode).toBe(400);
    expect((await postProfile({ displayName: 'x', extra: 1 })).statusCode).toBe(400);
    expect(
      (await postProfile({ displayName: 'x', registrationNumber: '9'.repeat(41) })).statusCode,
    ).toBe(400);
    expect(
      (await postProfile({ displayName: 'x' }, { cookie: userHeaders.cookie })).statusCode,
    ).toBe(403);
    expect(identity.calls).toEqual([]);
  });

  it('passes on a locked profile as 409', async () => {
    identity.next = { status: 409, body: { code: 'accountant_profile_locked' } };
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/accountant/profile',
      headers: userHeaders,
      payload: { displayName: 'x' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('accountant_profile_locked');
  });
});

describe('accountant verification (admin)', () => {
  it('lets support read the queue but not decide', async () => {
    const support = await adminSignIn('SUPPORT');
    const queue = await adminCall(support, 'GET', '/api/admin/accountants?status=pending');
    expect(queue.statusCode).toBe(200);
    expect(identity.calls[0]).toEqual({ op: 'queue', token: 'access-SUPPORT', args: ['pending'] });
    const approve = await adminCall(
      support,
      'POST',
      `/api/admin/accountants/${TARGET}/approve`,
      {},
    );
    expect(approve.statusCode).toBe(403);
    expect(approve.json().code).toBe('staff_role_required');
    expect(identity.calls).toHaveLength(1);
  });

  it('lets an admin approve, and reject or suspend with a listed reason only', async () => {
    const admin = await adminSignIn('ADMIN');
    expect(
      (await adminCall(admin, 'POST', `/api/admin/accountants/${TARGET}/approve`, {})).statusCode,
    ).toBe(200);
    const reject = await adminCall(admin, 'POST', `/api/admin/accountants/${TARGET}/reject`, {
      reason: 'registration_not_found',
    });
    expect(reject.statusCode).toBe(200);
    const noReason = await adminCall(admin, 'POST', `/api/admin/accountants/${TARGET}/suspend`, {});
    expect(noReason.statusCode).toBe(400);
    expect(noReason.json().code).toBe('reason_required');
    const freeText = await adminCall(admin, 'POST', `/api/admin/accountants/${TARGET}/suspend`, {
      reason: 'some words about the person',
    });
    expect(freeText.statusCode).toBe(400);
    expect(identity.calls.map((c) => c.args)).toEqual([
      [TARGET, 'approve', undefined],
      [TARGET, 'reject', 'registration_not_found'],
    ]);
  });

  it('refuses an unknown decision, a bad id and an unknown status before identity', async () => {
    const admin = await adminSignIn('ADMIN');
    expect(
      (await adminCall(admin, 'POST', `/api/admin/accountants/${TARGET}/delete`, {})).statusCode,
    ).toBe(400);
    expect(
      (await adminCall(admin, 'POST', '/api/admin/accountants/not-a-uuid/approve', {})).statusCode,
    ).toBe(400);
    expect((await adminCall(admin, 'GET', '/api/admin/accountants?status=wizard')).statusCode).toBe(
      400,
    );
    expect(identity.calls).toEqual([]);
  });

  it('needs the CSRF token for a decision and relays identity refusals', async () => {
    const admin = await adminSignIn('ADMIN');
    const noCsrf = await adminCall(
      admin,
      'POST',
      `/api/admin/accountants/${TARGET}/approve`,
      {},
      false,
    );
    expect(noCsrf.statusCode).toBe(403);
    identity.next = { status: 409, body: { code: 'transition_not_allowed' } };
    const refused = await adminCall(admin, 'POST', `/api/admin/accountants/${TARGET}/approve`, {});
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe('transition_not_allowed');
    identity.down = true;
    expect((await adminCall(admin, 'GET', '/api/admin/accountants')).statusCode).toBe(502);
  });
});

function base64Json(value: object) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** An unsigned token with these claims: the BFF only decodes the tier of a token it already trusts. */
function tokenWith(claims: Record<string, unknown>) {
  return `${base64Json({ alg: 'none' })}.${base64Json({ sub: 'user-1', ...claims })}.`;
}

/** `GET /api/v1/me` with a bearer token. */
function meWith(token: string) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/me',
    headers: { authorization: `Bearer ${token}` },
  });
}

describe('account tier (AC02)', () => {
  it('shows the tier of the token in /me, and personal for anything else', async () => {
    expect((await meWith(tokenWith({ tier: 'accountant' }))).json().tier).toBe('accountant');
    expect((await meWith(tokenWith({ tier: 'personal' }))).json().tier).toBe('personal');
    // an exchanged token names the acting person's tier in act only
    expect((await meWith(tokenWith({ act: { sub: 'a', tier: 'accountant' } }))).json().tier).toBe(
      'personal',
    );
    expect((await meWith('access-not-a-jwt')).json().tier).toBe('personal');
    const cookie = await app.inject({ method: 'GET', url: '/api/v1/me', headers: userHeaders });
    expect(cookie.json().tier).toBe('personal');
  });

  it('reads the tier fresh from identity with the person own token', async () => {
    identity.next = { status: 200, body: { tier: 'personal', request: null, canDowngrade: false } };
    const res = await app.inject({ method: 'GET', url: '/api/v1/me/tier', headers: userHeaders });
    expect(res.statusCode).toBe(200);
    expect(res.json().tier).toBe('personal');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(identity.calls).toEqual([{ op: 'tier.get', token: 'access-session', args: [] }]);
    expect((await app.inject({ method: 'GET', url: '/api/v1/me/tier' })).statusCode).toBe(401);
  });

  it('sends a trimmed upgrade request and logs none of it', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/me/tier/upgrade',
      headers: userHeaders,
      payload: { displayName: '  Tier-marker  ', registrationNumber: '' },
    });
    expect(res.statusCode).toBe(200);
    expect(identity.calls).toEqual([
      {
        op: 'tier.upgrade',
        token: 'access-session',
        args: [{ displayName: 'Tier-marker', registrationNumber: null }],
      },
    ]);
    expect(lines.join('')).not.toContain('Tier-marker');
  });

  it('needs the CSRF token and a valid body for the changing routes', async () => {
    const noCsrf = { cookie: userHeaders.cookie };
    const upgrade = await app.inject({
      method: 'POST',
      url: '/api/v1/me/tier/upgrade',
      headers: noCsrf,
      payload: { displayName: 'x' },
    });
    expect(upgrade.statusCode).toBe(403);
    expect(upgrade.json().code).toBe('csrf_token_invalid');
    const downgrade = await app.inject({
      method: 'POST',
      url: '/api/v1/me/tier/downgrade',
      headers: noCsrf,
    });
    expect(downgrade.statusCode).toBe(403);
    expect(downgrade.json().code).toBe('csrf_token_invalid');
    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/me/tier/upgrade',
      headers: userHeaders,
      payload: { displayName: '', extra: 1 },
    });
    expect(invalid.statusCode).toBe(400);
    expect(identity.calls).toEqual([]);
  });

  it('passes a refused downgrade on with its code, and an unreachable identity as 502', async () => {
    identity.next = { status: 409, body: { code: 'downgrade_blocked_active_grants' } };
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/me/tier/downgrade',
      headers: userHeaders,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('downgrade_blocked_active_grants');
    expect(identity.calls).toEqual([{ op: 'tier.downgrade', token: 'access-session', args: [] }]);
    identity.down = true;
    const down = await app.inject({
      method: 'POST',
      url: '/api/v1/me/tier/downgrade',
      headers: userHeaders,
    });
    expect(down.statusCode).toBe(502);
  });
});
