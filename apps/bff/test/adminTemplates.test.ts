// X18: e-mail templates and the staff audit list in the admin panel. The BFF forwards to notification-service and
// audit-service with the admin's own token after its own role check (ADMIN); the services check again.
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AdminAuditClient, StaffActionQuery } from '../src/clients/adminAudit.js';
import type { AdminTemplatesClient } from '../src/clients/adminTemplates.js';
import { loadConfig } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { AdminAuditService, AdminTemplatesService } from '../src/services/adminTemplates.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const NOW = Date.parse('2026-12-17T10:00:00Z');
const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };

const reply = (status: number, body?: unknown): Promise<UpstreamResponse> =>
  Promise.resolve({ status, body });

/** notification-service in miniature: calls are recorded with the token, the flag can be off. */
class FakeTemplates implements AdminTemplatesClient {
  calls: { op: string; token: string; name?: string; locale?: string }[] = [];
  flagOn = true;

  list(token: string) {
    this.calls.push({ op: 'list', token });
    if (!this.flagOn) return reply(404, { code: 'not_found' });
    return reply(200, {
      items: [
        {
          name: 'verify_email',
          category: 'transactional',
          locales: ['bg', 'en'],
          params: [{ name: 'link', kind: 'link', sample: 'https://app.taxfiller.localhost/x' }],
        },
      ],
    });
  }
  preview(token: string, name: string, locale: string) {
    this.calls.push({ op: 'preview', token, name, locale });
    if (name === 'nope') return reply(404, { code: 'template_not_found' });
    return reply(200, { name, locale, subject: 'Subject', html: '<p>Hi</p>', text: 'Hi' });
  }
  testSend(token: string, name: string, locale: string) {
    this.calls.push({ op: 'testSend', token, name, locale });
    return reply(200, { name, locale, status: 'sent' });
  }
}

class FakeAudit implements AdminAuditClient {
  calls: { token: string; query: StaffActionQuery }[] = [];

  staffActions(token: string, query: StaffActionQuery) {
    this.calls.push({ token, query });
    return reply(200, { items: [], nextCursor: null });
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
let templates: FakeTemplates;
let audit: FakeAudit;
const now = () => NOW;
const unused = {} as never;

beforeEach(async () => {
  templates = new FakeTemplates();
  audit = new FakeAudit();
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
      templates: new AdminTemplatesService(templates),
      audit: new AdminAuditService(audit),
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

function call(who: Staff, method: 'GET' | 'POST', url: string, csrf = true) {
  return app.inject({
    method,
    url,
    headers: {
      ...ADMIN_HEADERS,
      cookie: who.cookie,
      ...(csrf ? { 'x-csrf-token': who.csrf } : {}),
    },
  });
}

describe('admin e-mail templates (X18)', () => {
  it('forwards the list, a preview and a test send with the admin’s own token', async () => {
    const admin = await signIn('ADMIN:admin-1');
    expect((await call(admin, 'GET', '/api/admin/templates')).statusCode).toBe(200);
    const preview = await call(admin, 'GET', '/api/admin/templates/verify_email/bg');
    expect(preview.json()).toMatchObject({ locale: 'bg', subject: 'Subject' });
    const sent = await call(admin, 'POST', '/api/admin/templates/verify_email/en/test-send');
    expect(sent.json()).toEqual({ name: 'verify_email', locale: 'en', status: 'sent' });
    expect(templates.calls.map((c) => [c.op, c.token])).toEqual([
      ['list', 'access-ADMIN:admin-1'],
      ['preview', 'access-ADMIN:admin-1'],
      ['testSend', 'access-ADMIN:admin-1'],
    ]);
  });

  it('relays the service’s answer while the flag is off and for an unknown template', async () => {
    const admin = await signIn('ADMIN:admin-1');
    templates.flagOn = false;
    expect((await call(admin, 'GET', '/api/admin/templates')).statusCode).toBe(404);
    expect((await call(admin, 'GET', '/api/admin/templates/nope/en')).json()).toMatchObject({
      code: 'template_not_found',
    });
  });

  it('takes no address from the caller and refuses a bad name or language', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const badName = await call(admin, 'POST', '/api/admin/templates/Bad..Name/en/test-send');
    const badLocale = await call(admin, 'POST', '/api/admin/templates/verify_email/de/test-send');
    expect(badName.statusCode).toBe(400);
    expect(badLocale.statusCode).toBe(400);
    expect(templates.calls).toEqual([]);
  });

  it('needs the CSRF token to send', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const res = await call(admin, 'POST', '/api/admin/templates/verify_email/en/test-send', false);
    expect(res.statusCode).toBe(403);
    expect(templates.calls).toEqual([]);
  });

  it.each(['SUPPORT', 'ANALYST'])('refuses %s before calling the service', async (role) => {
    const staff = await signIn(`${role}:staff-1`);
    for (const [method, url] of [
      ['GET', '/api/admin/templates'],
      ['GET', '/api/admin/templates/verify_email/en'],
      ['POST', '/api/admin/templates/verify_email/en/test-send'],
      ['GET', '/api/admin/audit'],
    ] as const) {
      const res = await call(staff, method, url);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'staff_role_required' });
    }
    expect(templates.calls).toEqual([]);
    expect(audit.calls).toEqual([]);
  });
});

describe('admin audit list (X18)', () => {
  it('forwards the filters and paging with the admin’s own token', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const res = await call(
      admin,
      'GET',
      '/api/admin/audit?staffId=abc&permission=admin.flags.write&limit=50&cursor=xyz',
    );
    expect(res.statusCode).toBe(200);
    expect(audit.calls).toEqual([
      {
        token: 'access-ADMIN:admin-1',
        query: { staffId: 'abc', permission: 'admin.flags.write', limit: 50, cursor: 'xyz' },
      },
    ]);
  });

  it('refuses an unknown query field or a limit out of range', async () => {
    const admin = await signIn('ADMIN:admin-1');
    expect((await call(admin, 'GET', '/api/admin/audit?email=a@b.c')).statusCode).toBe(400);
    expect((await call(admin, 'GET', '/api/admin/audit?limit=500')).statusCode).toBe(400);
    expect(audit.calls).toEqual([]);
  });

  it('is not served without a session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/audit',
      headers: ADMIN_HEADERS,
    });
    expect(res.statusCode).toBe(401);
  });
});
