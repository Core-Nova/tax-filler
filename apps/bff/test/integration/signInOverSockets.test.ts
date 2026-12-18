// The BFF end to end over real sockets (TP04d): the built app listens on a port, the real OIDC and filing clients talk
// HTTP to a fake identity-service and a fake filing-service. What the browser does is a plain fetch with a cookie jar.
// Covered: PKCE sign-in and token exchange, the session cookie, CSRF, the access token reaching filing-service and
// never the browser, token renewal with the refresh token, logout, and a slow, failing or dropped upstream.
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SignJWT, decodeJwt, exportJWK, generateKeyPair, type JWK, type KeyLike } from 'jose';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { HttpOidcClient } from '../../src/oidc.js';
import { MemorySessionStore } from '../../src/session.js';
import { HttpDocumentClient, HttpFilingClient } from '../../src/upstream.js';

const USER = '4b5c6d7e-8f90-4a1b-9c2d-3e4f5a6b7c8d';
const FIRST_CODE = 'code-1';

const urlOf = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const listen = (server: Server) =>
  new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const close = (server: Server) =>
  new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

async function bodyOf(req: IncomingMessage): Promise<string> {
  let text = '';
  for await (const chunk of req) text += String(chunk);
  return text;
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** A fake identity-service: the token endpoint with PKCE and client authentication, and the signing keys. */
class FakeIdentity {
  readonly server = createServer((req, res) => void this.handle(req, res));
  challenges = new Map<string, string>();
  grants: { type: string; authorization: string | undefined; refreshToken?: string }[] = [];
  issued = 0;
  private key!: KeyLike;
  private jwk!: JWK;

  async start() {
    const pair = await generateKeyPair('RS256');
    this.key = pair.privateKey;
    this.jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    await listen(this.server);
  }

  get url() {
    return urlOf(this.server);
  }

  private async token(): Promise<string> {
    this.issued += 1;
    return new SignJWT({ roles: ['TAX_USER'], azp: 'taxfiller-bff', n: this.issued })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(this.url)
      .setAudience('taxfiller-api')
      .setSubject(USER)
      .setExpirationTime('1h')
      .sign(this.key);
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    if (req.url === '/oauth2/jwks') return sendJson(res, 200, { keys: [this.jwk] });
    if (req.url !== '/oauth2/token') return sendJson(res, 404, {});
    const form = new URLSearchParams(await bodyOf(req));
    const type = form.get('grant_type') ?? '';
    this.grants.push({
      type,
      authorization: req.headers.authorization,
      ...(form.get('refresh_token') ? { refreshToken: form.get('refresh_token') as string } : {}),
    });
    if (type === 'authorization_code' && !this.pkceHolds(form)) {
      return sendJson(res, 400, { error: 'invalid_grant' });
    }
    return sendJson(res, 200, {
      access_token: await this.token(),
      refresh_token: `refresh-${this.issued}`,
      expires_in: 600,
    });
  }

  private pkceHolds(form: URLSearchParams): boolean {
    const challenge = this.challenges.get(form.get('code') ?? '');
    const verifier = form.get('code_verifier') ?? '';
    return challenge === createHash('sha256').update(verifier).digest('base64url');
  }
}

type FilingMode = 'ok' | 'slow' | 'broken' | 'dropped';

/** A fake filing-service: remembers the bearer tokens it was called with, and can be slow, broken or drop calls. */
class FakeFiling {
  readonly server = createServer((req, res) => void this.handle(req, res));
  mode: FilingMode = 'ok';
  seen: { method: string; url: string; authorization: string | undefined }[] = [];

  private async handle(req: IncomingMessage, res: ServerResponse) {
    this.seen.push({
      method: req.method ?? '',
      url: req.url ?? '',
      authorization: req.headers.authorization,
    });
    await bodyOf(req);
    if (this.mode === 'slow') return;
    if (this.mode === 'dropped') return void req.socket.destroy();
    if (this.mode === 'broken')
      return sendJson(res, 500, { detail: 'java.lang.NullPointerException' });
    return sendJson(
      res,
      req.method === 'POST' ? 201 : 200,
      req.method === 'POST' ? { id: 'c-1' } : [],
    );
  }
}

/** What a browser keeps: cookies by name. */
class Browser {
  jar = new Map<string, string>();

  constructor(private base: string) {}

  async call(method: string, path: string, headers: Record<string, string> = {}, body?: unknown) {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(this.base + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const [name = '', value = ''] = pair.split('=');
      if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return res;
  }
}

const identity = new FakeIdentity();
const filing = new FakeFiling();
let app: FastifyInstance;
let browser: Browser;
let clock: number;

beforeAll(async () => {
  await identity.start();
  await listen(filing.server);
});
afterAll(async () => {
  await close(identity.server);
  await close(filing.server);
});

beforeEach(async () => {
  clock = 1_800_000_000_000;
  identity.grants = [];
  identity.issued = 0;
  filing.mode = 'ok';
  filing.seen = [];
  const config = loadConfig({
    LOG_LEVEL: 'silent',
    IDENTITY_ISSUER: identity.url,
    IDENTITY_INTERNAL_URL: identity.url,
    FILING_URL: urlOf(filing.server),
    DOCUMENT_URL: urlOf(filing.server),
  });
  app = await buildApp({
    config,
    store: new MemorySessionStore(() => clock),
    oidc: new HttpOidcClient(config),
    filing: new HttpFilingClient(urlOf(filing.server), 300),
    documents: new HttpDocumentClient(urlOf(filing.server), 300),
    now: () => clock,
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  browser = new Browser(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}`);
});
afterEach(async () => app.close());

/** Starts the sign-in, lets identity "authorize" (it keeps the PKCE challenge) and returns from it with the code. */
async function signIn(code = FIRST_CODE, tamper = '') {
  const login = await browser.call('GET', '/api/v1/auth/login');
  expect(login.status).toBe(302);
  const target = new URL(login.headers.get('location') as string);
  expect(target.origin).toBe(identity.url);
  identity.challenges.set(code, target.searchParams.get('code_challenge') as string);
  const state = (target.searchParams.get('state') as string) + tamper;
  return browser.call('GET', `/api/v1/auth/callback?code=${code}&state=${state}`);
}

async function me(): Promise<{ csrfToken: string; id: string }> {
  return (await browser.call('GET', '/api/v1/me')).json() as Promise<{
    csrfToken: string;
    id: string;
  }>;
}

describe('sign-in over real sockets', () => {
  it('PKCE code exchange with the client secret, then a session cookie that holds no token', async () => {
    const back = await signIn();
    expect(back.status).toBe(302);
    expect(identity.grants).toHaveLength(1);
    expect(identity.grants[0]?.authorization).toMatch(/^Basic /);
    const cookieLine = back.headers.getSetCookie().find((c) => c.startsWith('tf_session='));
    expect(cookieLine).toMatch(/HttpOnly/i);
    expect(cookieLine).toMatch(/SameSite=Lax/i);
    const jar = [...browser.jar.values()].join(' ');
    expect(jar).not.toContain('eyJ');
    expect((await me()).id).toBe(USER);
  });

  it('a callback with another state, or a code identity refuses, signs nobody in', async () => {
    const wrongState = await signIn(FIRST_CODE, 'x');
    expect(wrongState.status).toBe(400);
    expect(((await wrongState.json()) as { code: string }).code).toBe('login_state_invalid');
    browser.jar.clear();
    identity.challenges.clear();
    const login = await browser.call('GET', '/api/v1/auth/login');
    const state = new URL(login.headers.get('location') as string).searchParams.get('state');
    const refused = await browser.call('GET', `/api/v1/auth/callback?code=unknown&state=${state}`);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { code: string }).code).toBe('login_failed');
    expect((await browser.call('GET', '/api/v1/me')).status).toBe(401);
  });
});

describe('a signed-in browser', () => {
  beforeEach(async () => {
    await signIn();
  });

  it('CSRF: a change without the token is refused before filing-service is called', async () => {
    const refused = await browser.call(
      'POST',
      '/api/v1/cases',
      {},
      { country: 'BG', taxYear: 2026 },
    );
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { code: string }).code).toBe('csrf_token_invalid');
    expect(filing.seen).toHaveLength(0);
  });

  it('with the token the call reaches filing-service with the access token, which the browser never sees', async () => {
    const { csrfToken } = await me();
    const created = await browser.call(
      'POST',
      '/api/v1/cases',
      { 'x-csrf-token': csrfToken },
      { country: 'BG', taxYear: 2026 },
    );
    expect(created.status).toBe(201);
    const text = JSON.stringify([...created.headers]) + (await created.text());
    expect(text).not.toContain('eyJ');
    expect(filing.seen[0]?.authorization).toMatch(/^Bearer eyJ/);
  });

  it('an access token that ran out is renewed with the refresh token before the call', async () => {
    clock += 11 * 60 * 1000;
    const listed = await browser.call('GET', '/api/v1/cases');
    expect(listed.status).toBe(200);
    expect(identity.grants.map((g) => g.type)).toEqual(['authorization_code', 'refresh_token']);
    expect(identity.grants[1]?.refreshToken).toBe('refresh-1');
    // the one call filing-service saw carries the renewed token (the second one identity issued), not the old one
    expect(filing.seen).toHaveLength(1);
    const bearer = (filing.seen[0]?.authorization ?? '').replace('Bearer ', '');
    expect(decodeJwt(bearer)['n']).toBe(2);
  });

  it('logout ends the session for good', async () => {
    const { csrfToken } = await me();
    const out = await browser.call('POST', '/api/v1/auth/logout', { 'x-csrf-token': csrfToken });
    expect(out.status).toBe(204);
    expect((await browser.call('GET', '/api/v1/me')).status).toBe(401);
  });
});

describe('upstream trouble over real sockets', () => {
  beforeEach(async () => {
    await signIn();
  });

  it('a filing-service that does not answer in time is 504 upstream_timeout, one that fails 502', async () => {
    filing.mode = 'slow';
    const slow = await browser.call('GET', '/api/v1/cases');
    expect(slow.status).toBe(504);
    expect(((await slow.json()) as { code: string }).code).toBe('upstream_timeout');
    filing.mode = 'broken';
    const broken = await browser.call('GET', '/api/v1/cases');
    expect(broken.status).toBe(502);
    expect(await broken.text()).not.toContain('NullPointerException');
    // a connection dropped mid-call: a change is not retried, so the answer is the failure itself, not a timeout
    filing.mode = 'dropped';
    const { csrfToken } = await me();
    const dropped = await browser.call('POST', '/api/v1/cases', { 'x-csrf-token': csrfToken }, {});
    expect(dropped.status).toBe(502);
    expect(((await dropped.json()) as { code: string }).code).toBe('upstream_unavailable');
  });

  it('the session survives a failed upstream call', async () => {
    filing.mode = 'broken';
    await browser.call('GET', '/api/v1/cases');
    expect((await browser.call('GET', '/api/v1/me')).status).toBe(200);
  });
});
