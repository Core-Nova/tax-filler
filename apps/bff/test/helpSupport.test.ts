// OP08: help articles and support requests. The BFF forwards the person's own token to admin-service (which decides and
// hides everything while the flag `support.help_center` is off); the admin routes check the staff role first.
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  HttpHelpSupportClient,
  type AdminHelpSupportClient,
  type HelpSupportClient,
} from '../src/clients/helpSupport.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { Identity, OidcClient, TokenSet } from '../src/oidc.js';
import { AdminProxyService } from '../src/services/adminProxy.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import { AdminHelpSupportService, HelpSupportService } from '../src/services/helpSupport.js';
import { MemorySessionStore } from '../src/session.js';
import { CSRF, Recorder, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const NOW = Date.parse('2026-12-17T10:00:00Z');
const ADMIN = 'http://localhost:8088';
const ADMIN_HEADERS = { host: 'localhost:8088', origin: ADMIN };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const SECRET = 'Synthetic support text 41c2';

class FakeHelp extends Recorder implements HelpSupportClient {
  articles(token: string, lang: string, q: string | undefined) {
    return this.pick('articles', token, lang, q);
  }
  article(token: string, slug: string, lang: string) {
    return this.pick('article', token, slug, lang);
  }
  requests(token: string) {
    return this.pick('requests', token);
  }
  request(token: string, id: string) {
    return this.pick('request', token, id);
  }
  createRequest(token: string, body: unknown) {
    return this.pick('createRequest', token, body);
  }
}

class FakeAdminHelp extends Recorder implements AdminHelpSupportClient {
  allArticles(token: string) {
    return this.pick('allArticles', token);
  }
  anyArticle(token: string, id: string) {
    return this.pick('anyArticle', token, id);
  }
  createArticle(token: string, body: unknown) {
    return this.pick('createArticle', token, body);
  }
  changeArticle(token: string, id: string, body: unknown) {
    return this.pick('changeArticle', token, id, body);
  }
  setArticleStatus(token: string, id: string, action: 'publish' | 'unpublish') {
    return this.pick('setArticleStatus', token, id, action);
  }
  inbox(token: string, status: string | undefined) {
    return this.pick('inbox', token, status);
  }
  inboxRequest(token: string, id: string) {
    return this.pick('inboxRequest', token, id);
  }
  reply(token: string, id: string, body: unknown) {
    return this.pick('reply', token, id, body);
  }
  close(token: string, id: string) {
    return this.pick('close', token, id);
  }
}

/** The admin sign-in `code` is `<ROLES>:<user>` ("ADMIN:admin-1"). */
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

const config = loadConfig({ LOG_LEVEL: 'info' });
const userHeaders = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
let app: FastifyInstance;
let help: FakeHelp;
let staff: FakeAdminHelp;
let lines: string[];
const now = () => NOW;

beforeEach(async () => {
  lines = [];
  const store = new MemorySessionStore(now);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: 'access-own',
      refreshToken: 'r',
      accessExpiresAt: NOW + 3_600_000,
      csrfToken: CSRF,
      createdAt: NOW,
      lastSeenAt: NOW,
    },
    1800,
  );
  help = new FakeHelp();
  staff = new FakeAdminHelp();
  const unused = {} as never;
  app = await buildApp({
    config,
    store,
    oidc: staffOidc,
    filing: unusedFiling,
    documents: unusedDocs,
    helpSupport: new HelpSupportService(help),
    admin: {
      sessions: new AdminSessionService(staffOidc, new MemorySessionStore(now), {
        idleSeconds: 7200,
        maxMs: 28_800_000,
        now,
      }),
      proxy: new AdminProxyService(unused, unused, unused),
      helpSupport: new AdminHelpSupportService(staff),
    },
    logStream: new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    }),
    now,
  });
});

afterEach(async () => {
  await app.close();
});

const jar = (res: { cookies: { name: string; value: string }[] }) =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

async function signIn(code: string): Promise<{ cookie: string; csrf: string }> {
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

describe('help language reaches admin-service', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('the list and the article are asked for in the language of the request', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: URL | string) => {
      urls.push(String(url));
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const client = new HttpHelpSupportClient(ADMIN);
    await client.articles('t', 'en', undefined);
    await client.articles('t', 'bg', 'login');
    await client.article('t', 'upload', 'en');
    expect(urls).toEqual([
      `${ADMIN}/v1/help/articles?lang=en`,
      `${ADMIN}/v1/help/articles?lang=bg&q=login`,
      `${ADMIN}/v1/help/articles/upload?lang=en`,
    ]);
  });
});

describe('help articles and support requests for a person', () => {
  it('lists articles in the language asked for, else the browser language, with the own token', async () => {
    help.by.articles = { status: 200, body: { articles: [] } };
    const asked = await app.inject({
      method: 'GET',
      url: '/api/v1/help/articles?lang=en&q=%20login%20',
      headers: userHeaders,
    });
    expect(asked.statusCode).toBe(200);
    expect(help.callOf('articles')?.args).toEqual(['access-own', 'en', 'login']);

    help.calls = [];
    await app.inject({
      method: 'GET',
      url: '/api/v1/help/articles',
      headers: { ...userHeaders, 'accept-language': 'bg-BG,bg;q=0.9' },
    });
    expect(help.callOf('articles')?.args).toEqual(['access-own', 'bg', undefined]);
  });

  it('opens one article and relays a 404 unchanged; a bad slug or language never reaches the service', async () => {
    help.by.article = { status: 404, body: { code: 'article_not_found' } };
    const missing = await app.inject({
      method: 'GET',
      url: '/api/v1/help/articles/no-such?lang=bg',
      headers: userHeaders,
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().code).toBe('article_not_found');
    expect(help.callOf('article')?.args).toEqual(['access-own', 'no-such', 'bg']);

    help.calls = [];
    const badSlug = await app.inject({
      method: 'GET',
      url: '/api/v1/help/articles/Not_A_Slug',
      headers: userHeaders,
    });
    expect(badSlug.statusCode).toBe(404);
    const badLang = await app.inject({
      method: 'GET',
      url: '/api/v1/help/articles?lang=de',
      headers: userHeaders,
    });
    expect(badLang.statusCode).toBe(400);
    expect(help.calls).toHaveLength(0);
  });

  it('needs a session: no cookie is 401 and nothing is called', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/support/requests' });
    expect(res.statusCode).toBe(401);
    expect(help.calls).toHaveLength(0);
  });

  it('sends a request with the CSRF token, never logs the message, and relays the 409 limit', async () => {
    help.by.createRequest = { status: 201, body: { id: ID, status: 'open' } };
    const body = { category: 'account', message: SECRET };
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/support/requests',
      headers: userHeaders,
      payload: body,
    });
    expect(created.statusCode).toBe(201);
    expect(help.callOf('createRequest')?.args).toEqual(['access-own', body]);

    const noCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/support/requests',
      headers: { cookie: userHeaders.cookie },
      payload: body,
    });
    expect(noCsrf.statusCode).toBe(403);

    help.by.createRequest = { status: 409, body: { code: 'too_many_open_requests' } };
    const limited = await app.inject({
      method: 'POST',
      url: '/api/v1/support/requests',
      headers: userHeaders,
      payload: body,
    });
    expect(limited.json().code).toBe('too_many_open_requests');

    const tooLong = await app.inject({
      method: 'POST',
      url: '/api/v1/support/requests',
      headers: userHeaders,
      payload: { category: 'account', message: 'x'.repeat(4001) },
    });
    expect(tooLong.statusCode).toBe(400);
    expect(lines.join('')).not.toContain(SECRET);
  });

  it("reads one own request; another person's is the service's 404", async () => {
    help.by.request = { status: 404, body: { code: 'request_not_found' } };
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/support/requests/${ID}`,
      headers: userHeaders,
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('request_not_found');
    expect(help.callOf('request')?.args).toEqual(['access-own', ID]);
  });
});

describe('help articles and the support inbox in the admin panel', () => {
  it('lets ADMIN edit and publish articles with the admin token', async () => {
    const admin = await signIn('ADMIN:admin-1');
    const headers = { ...ADMIN_HEADERS, cookie: admin.cookie, 'x-csrf-token': admin.csrf };
    const body = { slug: 'upload', language: 'bg', category: 'documents', title: 'T', body: 'B' };
    staff.by.createArticle = { status: 201, body: { id: ID } };
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/help/articles',
      headers,
      payload: body,
    });
    expect(created.statusCode).toBe(201);
    expect(staff.callOf('createArticle')?.args).toEqual(['access-ADMIN:admin-1', body]);

    await app.inject({ method: 'POST', url: `/api/admin/help/articles/${ID}/publish`, headers });
    await app.inject({ method: 'POST', url: `/api/admin/help/articles/${ID}/unpublish`, headers });
    expect(staff.calls.filter((c) => c.op === 'setArticleStatus').map((c) => c.args[2])).toEqual([
      'publish',
      'unpublish',
    ]);
  });

  it('refuses article editing to SUPPORT here, before admin-service is called', async () => {
    const support = await signIn('SUPPORT:support-1');
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/help/articles',
      headers: { ...ADMIN_HEADERS, cookie: support.cookie },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('staff_role_required');
    expect(staff.calls).toHaveLength(0);
  });

  it('lets SUPPORT read, answer and close requests; ANALYST is refused', async () => {
    const support = await signIn('SUPPORT:support-1');
    const headers = { ...ADMIN_HEADERS, cookie: support.cookie, 'x-csrf-token': support.csrf };
    staff.by.inbox = { status: 200, body: { requests: [] } };
    const inbox = await app.inject({
      method: 'GET',
      url: '/api/admin/support/requests?status=answered',
      headers,
    });
    expect(inbox.statusCode).toBe(200);
    expect(staff.callOf('inbox')?.args).toEqual(['access-SUPPORT:support-1', 'answered']);

    await app.inject({
      method: 'POST',
      url: `/api/admin/support/requests/${ID}/replies`,
      headers,
      payload: { message: SECRET },
    });
    expect(staff.callOf('reply')?.args).toEqual([
      'access-SUPPORT:support-1',
      ID,
      { message: SECRET },
    ]);
    await app.inject({ method: 'POST', url: `/api/admin/support/requests/${ID}/close`, headers });
    expect(staff.ops()).toEqual(['inbox', 'reply', 'close']);
    expect(lines.join('')).not.toContain(SECRET);

    const analyst = await signIn('ANALYST:analyst-1');
    const refused = await app.inject({
      method: 'GET',
      url: '/api/admin/support/requests',
      headers: { ...ADMIN_HEADERS, cookie: analyst.cookie },
    });
    expect(refused.statusCode).toBe(403);
    expect(staff.ops()).toEqual(['inbox', 'reply', 'close']);
  });

  it('relays the 404 of the flag being off', async () => {
    const admin = await signIn('ADMIN:admin-1');
    staff.by.inbox = { status: 404, body: { code: 'not_found' } };
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/support/requests',
      headers: { ...ADMIN_HEADERS, cookie: admin.cookie },
    });
    expect(res.statusCode).toBe(404);
  });
});
