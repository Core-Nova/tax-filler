// P09: every route that changes something and is reached with the session cookie checks the CSRF token. The test walks
// the BFF's whole route table (every optional part wired) and sends each POST, PUT, PATCH and DELETE route a request with
// a live cookie session but no `x-csrf-token`: it must be refused with 403 `csrf_token_invalid` before any handler runs.
// Routes that act without a session are listed below on purpose; a new one fails until it is listed (or checked).
import type * as FastifyModule from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp, type Deps } from '../src/app.js';
import { adminCookieName, loadConfig, sessionCookieName } from '../src/config.js';
import { MemorySessionStore, type Session } from '../src/session.js';

const routes = vi.hoisted(() => [] as { method: string; url: string }[]);

// every Fastify instance the BFF makes reports its routes here, so the test sees the real table
vi.mock('fastify', async (importOriginal) => {
  const actual = await importOriginal<typeof FastifyModule>();
  const make = ((options?: unknown) => {
    const app = (actual.default as unknown as (o?: unknown) => FastifyInstance)(options);
    app.addHook('onRoute', (route) => {
      const methods = Array.isArray(route.method) ? route.method : [route.method];
      for (const method of methods) routes.push({ method, url: route.url });
    });
    return app;
  }) as unknown as typeof actual.default;
  return { ...actual, default: make, fastify: make };
});

/**
 * Changing routes that need no CSRF token, each with the reason. No signed webhook exists yet: one would be listed here
 * with "signature checked" as the reason, and its test would prove the signature check instead.
 */
const NO_CSRF: Record<string, string> = {
  'POST /api/v1/auth/register': 'anonymous: no session to ride on',
  'POST /api/v1/auth/verify-email': 'anonymous: the one-time link token is the proof',
  'POST /api/v1/auth/password-reset/requests': 'anonymous: the same answer for every address',
  'POST /api/v1/auth/password-reset/confirm': 'anonymous: the one-time reset token is the proof',
  'POST /api/v1/estimate': 'anonymous estimate: no session, nothing stored',
  'POST /api/v1/calendar/rsvp':
    'anonymous: the signed link token of a meeting invitation is the proof',
  'POST /api/v1/email/unsubscribe/view':
    'U11: anonymous, changes nothing; the signed unsubscribe token is the proof',
  'POST /api/v1/email/unsubscribe':
    'U11: anonymous; the signed unsubscribe token naming account and category is the proof',
  'POST /api/analytics/view':
    'OP03: counts a screen by its template, signed in or out; changes nothing else',
  'POST /api/v1/firms/:slug/sign-up':
    "AF56: anonymous sign-up from a firm's public page; no session to ride on, the same answer for every address",
};

const CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const NOW = 1_800_000_000_000;

/** A stand-in for every collaborator: the requests under test are refused before any of them is used. */
function unused(): never {
  const stub: unknown = new Proxy(() => undefined, {
    get: (_target, key) => (key === 'then' ? undefined : stub),
    apply: () => Promise.reject(new Error('not reached in this test')),
  });
  return stub as never;
}

const session = (id: string): Session => ({
  id,
  userId: 'user-1',
  roles: ['TAX_USER', 'ACCOUNTANT', 'ADMIN'],
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  accessExpiresAt: NOW + 600_000,
  csrfToken: 'the-right-token',
  createdAt: NOW,
  lastSeenAt: NOW,
});

const config = loadConfig({ LOG_LEVEL: 'silent' });
const store = new MemorySessionStore(() => NOW);
let app: FastifyInstance;

beforeAll(async () => {
  await store.set(session('user-session'), 1800);
  const deps: Deps = {
    config,
    store,
    oidc: unused(),
    filing: unused(),
    documents: unused(),
    flags: unused(),
    admin: {
      sessions: { authenticate: async () => session('admin-session') } as never,
      proxy: unused(),
      versions: unused(),
      accountants: unused(),
      packs: unused(),
    },
    finish: unused(),
    obligations: unused(),
    advanceTax: unused(),
    documentTypes: unused(),
    estimate: unused(),
    analytics: unused(),
    account: unused(),
    accountantProfile: unused(),
    delegation: unused(),
    firm: unused(),
    notifications: unused(),
    firmInvite: unused(),
    portalInvite: unused(),
    workspaces: unused(),
    handoff: unused(),
    caseDeletion: unused(),
    portal: unused(),
    questionnaire: unused(),
    journey: unused(),
    publicPages: unused(),
    returns: unused(),
    now: () => NOW,
  };
  app = await buildApp(deps);
  await app.ready();
});

afterAll(async () => {
  await app?.close();
});

const concrete = (url: string) =>
  url.replace(/:[A-Za-z0-9_]+/g, '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90').replace(/\*/g, 'x');

function requestOf(method: string, url: string) {
  const admin = url.startsWith('/api/admin');
  return {
    method: method as 'POST',
    url: concrete(url),
    headers: admin
      ? { cookie: `${adminCookieName(config)}=admin-session`, origin: config.ADMIN_APP_ORIGIN }
      : { cookie: `${sessionCookieName(config)}=user-session` },
    payload: {},
  };
}

describe('CSRF on every changing route (P09)', () => {
  it('walks a full route table', () => {
    const changing = routes.filter((r) => CHANGING.has(r.method));
    expect(changing.length).toBeGreaterThan(60);
    // a few known corners of the table, so a wiring change that drops a part is noticed
    for (const known of [
      'POST /api/v1/auth/logout',
      'POST /api/v1/account/deletion',
      'POST /api/v1/account/deletion/reauthentication',
      'PUT /api/v1/cases/:id/answers/:key',
      'POST /api/admin/auth/logout',
    ]) {
      expect(changing.map((r) => `${r.method} ${r.url}`)).toContain(known);
    }
  });

  it('refuses each one without the token when the cookie session is live, except the listed anonymous ones', async () => {
    const unchecked: string[] = [];
    const seen = new Set<string>();
    for (const { method, url } of routes) {
      const key = `${method} ${url}`;
      if (!CHANGING.has(method) || seen.has(key)) continue;
      seen.add(key);
      const res = await app.inject(requestOf(method, url));
      const refused = res.statusCode === 403 && res.json().code === 'csrf_token_invalid';
      if (!refused) unchecked.push(`${key} -> ${res.statusCode}`);
    }
    const unlisted = unchecked.filter((line) => !(line.split(' -> ')[0]! in NO_CSRF));
    expect(unlisted).toEqual([]);
    // the allow list holds only routes that exist and really go unchecked
    expect(unchecked.map((line) => line.split(' -> ')[0]).sort()).toEqual(
      Object.keys(NO_CSRF).sort(),
    );
  });

  it('a wrong token is refused like a missing one', async () => {
    const res = await app.inject({
      ...requestOf('POST', '/api/v1/auth/logout'),
      headers: {
        cookie: `${sessionCookieName(config)}=user-session`,
        'x-csrf-token': 'the-wrong-token',
      },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('csrf_token_invalid');
  });
});
