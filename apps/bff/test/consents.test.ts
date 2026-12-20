import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ExportClient, IdentityAccountClient } from '../src/clients/account.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { consentChannel } from '../src/models/account.js';
import type { OidcClient, RegisterAcceptance } from '../src/oidc.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { AccountService } from '../src/services/account.js';
import { AccountExportService } from '../src/services/accountExport.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

/** D15: the consent routes pass through to identity with the user's token; the channel comes from the platform header. */
const CLOCK = Date.parse('2026-12-17T10:00:00Z');
const URL_ = '/api/v1/account/consents';

const OVERVIEW = {
  requiresAcceptance: false,
  purposes: [
    {
      purpose: 'terms',
      currentVersion: '2026-12',
      required: true,
      withdrawable: false,
      status: 'given',
      version: '2026-12',
      decidedAt: '2026-12-17T10:00:00Z',
      channel: 'web',
      requiresAcceptance: false,
    },
  ],
  history: [],
};

class FakeIdentity implements Pick<IdentityAccountClient, 'consents' | 'decideConsent'> {
  calls: { op: string; args: unknown[] }[] = [];
  answer: UpstreamResponse | 'throw' = { status: 200, body: OVERVIEW };
  private pick(op: string, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, args });
    if (this.answer === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(this.answer);
  }
  consents() {
    return this.pick('consents');
  }
  decideConsent(_t: string, decision: unknown) {
    return this.pick('decideConsent', decision);
  }
}

let app: FastifyInstance;
let identity: FakeIdentity;
let registered: { email: string; acceptance: RegisterAcceptance | undefined }[];
const config = loadConfig({ LOG_LEVEL: 'silent' });
const cookie = `${sessionCookieName(config)}=sess-1`;
const headers = { cookie, 'x-csrf-token': CSRF };

beforeEach(async () => {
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
  identity = new FakeIdentity();
  registered = [];
  const recordingOidc: OidcClient = {
    ...oidc,
    register: async (email, _password, acceptance) => {
      registered.push({ email, acceptance });
      if (acceptance?.acceptTerms === false)
        return { status: 400, body: { code: 'terms_not_accepted' } };
      return { status: 202, body: { status: 'verification_sent' } };
    },
  };
  const noExport: ExportClient = {
    fetchPart: async (part) => ({ part, status: 0, body: undefined }),
  };
  app = await buildApp({
    config,
    store,
    oidc: recordingOidc,
    filing: unusedFiling,
    documents: unusedDocs,
    account: {
      account: new AccountService(
        identity as unknown as IdentityAccountClient,
        config.IDENTITY_ISSUER,
      ),
      export: new AccountExportService(
        noExport,
        new MemoryRateLimiter(() => CLOCK),
        { limit: 3, windowSeconds: 3600 },
        () => CLOCK,
      ),
    },
    now: () => CLOCK,
  });
});

describe('consent routes', () => {
  it('reads the consents with the user own token, never cached', async () => {
    const res = await app.inject({ method: 'GET', url: URL_, headers });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json().purposes[0].purpose).toBe('terms');
    expect(identity.calls).toEqual([{ op: 'consents', args: [] }]);
  });

  it('passes a decision with the channel taken from the platform header, not from the body', async () => {
    const payload = { purpose: 'terms', version: '2026-12', decision: 'given' };
    await app.inject({ method: 'POST', url: URL_, headers, payload });
    await app.inject({
      method: 'POST',
      url: URL_,
      headers: { ...headers, 'x-client-platform': 'ios' },
      payload,
    });
    expect(identity.calls).toEqual([
      { op: 'decideConsent', args: [{ ...payload, channel: 'web' }] },
      { op: 'decideConsent', args: [{ ...payload, channel: 'app' }] },
    ]);
  });

  it('V13: the health_data purpose goes through like any other; a delegate is refused by identity (owner in person)', async () => {
    const payload = { purpose: 'health_data', version: '1', decision: 'given' };
    await app.inject({ method: 'POST', url: URL_, headers, payload });
    expect(identity.calls).toEqual([
      { op: 'decideConsent', args: [{ ...payload, channel: 'web' }] },
    ]);
    identity.answer = { status: 403, body: { code: 'owner_in_person_required' } };
    const refused = await app.inject({ method: 'POST', url: URL_, headers, payload });
    expect(refused.statusCode).toBe(403);
    expect(refused.json<{ code: string }>().code).toBe('owner_in_person_required');
  });

  it('refuses a body with unknown fields or a bad decision before identity is called', async () => {
    for (const payload of [
      { purpose: 'terms', version: '1', decision: 'given', channel: 'app' },
      { purpose: 'terms', version: '1', decision: 'maybe' },
      { purpose: 'Terms!', version: '1', decision: 'given' },
      { purpose: 'terms', version: '', decision: 'given' },
    ]) {
      const res = await app.inject({ method: 'POST', url: URL_, headers, payload });
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('validation_failed');
    }
    expect(identity.calls).toEqual([]);
  });

  it('needs a session, and a POST needs the CSRF token', async () => {
    expect((await app.inject({ method: 'GET', url: URL_ })).statusCode).toBe(401);
    const noCsrf = await app.inject({
      method: 'POST',
      url: URL_,
      headers: { cookie },
      payload: { purpose: 'terms', version: '1', decision: 'given' },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(identity.calls).toEqual([]);
  });

  it('keeps identity refusals and turns an unreachable identity into 502', async () => {
    identity.answer = { status: 409, body: { code: 'withdrawal_not_allowed' } };
    const payload = { purpose: 'terms', version: '1', decision: 'withdrawn' };
    const refused = await app.inject({ method: 'POST', url: URL_, headers, payload });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().code).toBe('withdrawal_not_allowed');
    identity.answer = 'throw';
    const down = await app.inject({ method: 'GET', url: URL_, headers });
    expect(down.statusCode).toBe(502);
    expect(down.json().code).toBe('upstream_error');
  });
});

const register = (payload: object, extra: Record<string, string> = {}) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload,
    headers: { 'content-type': 'application/json', ...extra },
  });

describe('sign-up acceptance', () => {
  it('passes the ticked box with the channel; an older client without the field passes nothing', async () => {
    const base = { email: 'a@example.test', password: 'long enough pw' };
    expect(
      (await register({ ...base, acceptTerms: true }, { 'x-client-platform': 'android' }))
        .statusCode,
    ).toBe(202);
    expect((await register(base)).statusCode).toBe(202);
    expect(registered.map((r) => r.acceptance)).toEqual([
      { acceptTerms: true, channel: 'app' },
      undefined,
    ]);
  });

  it('answers terms_not_accepted when the box was not ticked', async () => {
    const res = await register({
      email: 'a@example.test',
      password: 'long enough pw',
      acceptTerms: false,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('terms_not_accepted');
  });

  it('derives the channel from the platform header', () => {
    expect(consentChannel('ios')).toBe('app');
    expect(consentChannel('android')).toBe('app');
    expect(consentChannel('web')).toBe('web');
    expect(consentChannel(undefined)).toBe('web');
    expect(consentChannel(['ios', 'ios'])).toBe('web');
  });
});
