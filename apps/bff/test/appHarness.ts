import type { FastifyInstance } from 'fastify';
import { expect } from 'vitest';
import { buildApp } from '../src/app.js';
import { type Config, loadConfig } from '../src/config.js';
import { type Identity, type OidcClient, OidcError, type TokenSet } from '../src/oidc.js';
import { MemorySessionStore } from '../src/session.js';
import type {
  AnswerOptions,
  DocumentClient,
  FilingClient,
  UpstreamResponse,
} from '../src/upstream.js';

/** Stands in for identity-service. The real one is exercised by scripts/smoke-bff.mjs. */
export class FakeOidc implements OidcClient {
  exchanges: { code: string; verifier: string }[] = [];
  refreshes = 0;
  failRefresh = false;
  authorizeUrl(state: string, challenge: string, uiLocales?: string) {
    const locales = uiLocales ? `&ui_locales=${uiLocales}` : '';
    return `http://identity.test/oauth2/authorize?state=${state}&code_challenge=${challenge}${locales}`;
  }
  async exchangeCode(code: string, verifier: string): Promise<TokenSet> {
    this.exchanges.push({ code, verifier });
    if (code === 'bad') throw new Error('invalid_grant');
    return { accessToken: `access-for-${code}`, refreshToken: 'refresh-1', expiresInSeconds: 600 };
  }
  async refresh(): Promise<TokenSet> {
    this.refreshes += 1;
    if (this.failRefresh) throw new OidcError('invalid_grant', 400);
    return {
      accessToken: `access-refreshed-${this.refreshes}`,
      refreshToken: `refresh-${this.refreshes + 1}`,
      expiresInSeconds: 600,
    };
  }
  async verifyAccessToken(token: string): Promise<Identity> {
    if (!token.startsWith('access-')) throw new Error('bad token');
    // a code ending in `-sid` stands for a token carrying identity's session id
    return token.endsWith('-sid')
      ? { userId: 'user-1', roles: ['TAX_USER'], sid: `sid-of-${token}` }
      : { userId: 'user-1', roles: ['TAX_USER'] };
  }
  /** The browser address each registration was sent with (identity's per-address sign-up limit keys on it). */
  registerIps: string[] = [];
  async register(email: string, password: string, _acceptance?: unknown, clientIp = '') {
    this.registerIps.push(clientIp);
    if (password.length < 10) return { status: 400, body: { code: 'weak_password' } };
    return { status: 202, body: { status: 'verification_sent', email } };
  }
  async verifyEmail(token: string) {
    return token === 'good' ? { status: 204, body: undefined } : { status: 400, body: {} };
  }
  resetRequests: { email: string; ip: string }[] = [];
  failResetRequest = false;
  async requestPasswordReset(email: string, ip: string) {
    this.resetRequests.push({ email, ip });
    if (this.failResetRequest) throw new Error('connection refused');
    return { status: 202, body: { status: 'reset_requested' } };
  }
  async confirmPasswordReset(token: string, newPassword: string) {
    if (token === 'good' && newPassword.length >= 10) return { status: 204, body: undefined };
    if (token === 'good') return { status: 400, body: { code: 'weak_password' } };
    if (token === 'odd') return { status: 400, body: {} };
    if (token === 'down') return { status: 503, body: undefined };
    return { status: 400, body: { code: 'invalid_token' } };
  }
}

/** Stands in for filing-service and records what the BFF sent it. */
export class FakeFiling implements FilingClient {
  calls: { op: string; token: string; args: unknown[] }[] = [];
  next: UpstreamResponse = { status: 200, body: { ok: true } };
  private record(op: string, token: string, ...args: unknown[]) {
    this.calls.push({ op, token, args });
    return Promise.resolve(this.next);
  }
  createCase(token: string, request: unknown) {
    return this.record('createCase', token, request);
  }
  listCases(token: string) {
    return this.record('listCases', token);
  }
  interview(token: string, caseId: string, at?: string, view?: 'block') {
    return this.record('interview', token, caseId, at, ...(view ? [view] : []));
  }
  answer(token: string, caseId: string, key: string, value: unknown, options: AnswerOptions) {
    return this.record('answer', token, caseId, key, value, options);
  }
  getCase(token: string, caseId: string) {
    return this.record('getCase', token, caseId);
  }
  requiredDocuments(token: string, caseId: string) {
    return this.record('requiredDocuments', token, caseId);
  }
  caseDocuments(token: string, caseId: string) {
    return this.record('caseDocuments', token, caseId);
  }
  proposal(token: string, caseId: string, documentId: string) {
    return this.record('proposal', token, caseId, documentId);
  }
  confirm(
    token: string,
    caseId: string,
    documentId: string,
    fields: Record<string, unknown>,
    ifMatch: string | undefined,
  ) {
    return this.record('confirm', token, caseId, documentId, fields, ifMatch);
  }
  manual(token: string, caseId: string, documentId: string, body: unknown) {
    return this.record('manual', token, caseId, documentId, body);
  }
  placeDocument(token: string, caseId: string, documentId: string, docType: string) {
    return this.record('placeDocument', token, caseId, documentId, docType);
  }
  documentFields(token: string, caseId: string, docType: string) {
    return this.record('documentFields', token, caseId, docType);
  }
  documentValues(token: string, caseId: string, documentId: string) {
    return this.record('documentValues', token, caseId, documentId);
  }
  removeDocument(token: string, caseId: string, documentId: string, ifMatch: string | undefined) {
    return this.record('removeDocument', token, caseId, documentId, ifMatch);
  }
}

/** Documents are covered in documents.test.ts; here the service just has to exist. */
export const noDocuments: DocumentClient = {
  list: async () => ({ status: 200, body: { documents: [] } }),
  create: async () => ({ status: 201, body: {} }),
  complete: async () => ({ status: 202, body: {} }),
  get: async () => ({ status: 200, body: {} }),
  remove: async () => ({ status: 204, body: undefined }),
  text: () => Promise.resolve({ status: 404, body: undefined }),
  pageImage: async () => ({ status: 404, body: undefined }),
};

export function cookiesOf(res: { cookies: { name: string; value: string }[] }) {
  return Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
}
export function cookieHeader(jar: Record<string, string>) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

export function postJson(
  app: FastifyInstance,
  url: string,
  payload: object,
  headers: Record<string, string> = {},
) {
  return app.inject({
    method: 'POST',
    url,
    payload,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

export const REQUESTS = '/api/v1/auth/password-reset/requests';
export const CONFIRM = '/api/v1/auth/password-reset/confirm';

/** The app under test with its fakes; `make` builds a fresh one, the tests read the parts they need. */
export class AppHarness {
  config!: Config;
  store!: MemorySessionStore;
  oidc!: FakeOidc;
  filing!: FakeFiling;
  app!: FastifyInstance;
  clock!: number;

  async make(overrides: Record<string, string> = {}) {
    this.config = loadConfig({ LOG_LEVEL: 'silent', ...overrides });
    this.clock = 1_800_000_000_000;
    this.store = new MemorySessionStore(() => this.clock);
    this.oidc = new FakeOidc();
    this.filing = new FakeFiling();
    this.app = await buildApp({
      config: this.config,
      store: this.store,
      oidc: this.oidc,
      filing: this.filing,
      documents: noDocuments,
      now: () => this.clock,
    });
  }

  /** Runs login + callback and returns the browser's cookie jar. */
  async signIn(code = 'c1', jar: Record<string, string> = {}) {
    const login = await this.app.inject({
      method: 'GET',
      url: '/api/v1/auth/login',
      headers: { cookie: cookieHeader(jar) },
    });
    expect(login.statusCode).toBe(302);
    Object.assign(jar, cookiesOf(login));
    const state = new URL(login.headers.location as string).searchParams.get('state')!;
    const cb = await this.app.inject({
      method: 'GET',
      url: `/api/v1/auth/callback?code=${code}&state=${state}`,
      headers: { cookie: cookieHeader(jar) },
    });
    Object.assign(jar, cookiesOf(cb));
    return { jar, cb, state };
  }

  /** Signs in and reads the CSRF token the browser would send back. */
  async signedIn() {
    const { jar } = await this.signIn();
    const csrf = (
      await this.app.inject({
        method: 'GET',
        url: '/api/v1/me',
        headers: { cookie: cookieHeader(jar) },
      })
    ).json().csrfToken as string;
    return { cookie: cookieHeader(jar), csrf };
  }
}
