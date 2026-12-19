import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ExportClient, IdentityAccountClient } from '../src/clients/account.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { AccountService } from '../src/services/account.js';
import { AccountExportService } from '../src/services/accountExport.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const CLOCK = Date.parse('2026-12-18T10:00:00Z');
const URL = '/api/v1/account/phone';
// test-quality: synthetic reserved test range, not a real number
const NUMBER = '+359000000001';
// test-quality: synthetic code that no service issued
const CODE = '123456';
const SENT = {
  status: 'code_sent',
  expiresAt: '2026-12-18T10:10:00Z',
  resendAfter: '2026-12-18T10:01:00Z',
};

type Ops = 'phone' | 'setPhone' | 'resendPhoneCode' | 'confirmPhone' | 'removePhone';

class FakeIdentity implements Pick<IdentityAccountClient, Ops> {
  calls: { op: string; token: string; args: unknown[] }[] = [];
  by: Partial<Record<Ops, UpstreamResponse>> = {};
  private pick(op: Ops, token: string, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, token, args });
    return Promise.resolve(this.by[op] ?? { status: 200, body: {} });
  }
  phone(t: string) {
    return this.pick('phone', t);
  }
  setPhone(t: string, number: string) {
    return this.pick('setPhone', t, number);
  }
  resendPhoneCode(t: string) {
    return this.pick('resendPhoneCode', t);
  }
  confirmPhone(t: string, code: string) {
    return this.pick('confirmPhone', t, code);
  }
  removePhone(t: string) {
    return this.pick('removePhone', t);
  }
}

let app: FastifyInstance;
let identity: FakeIdentity;
let lines: string[];
const config = loadConfig({ LOG_LEVEL: 'info' });
const cookie = `${sessionCookieName(config)}=sess-1`;
const headers = { cookie, 'x-csrf-token': CSRF };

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
      accessToken: 'access-own',
      refreshToken: 'r',
      accessExpiresAt: CLOCK + 600_000,
      csrfToken: CSRF,
      createdAt: CLOCK,
      lastSeenAt: CLOCK,
    },
    1800,
  );
  identity = new FakeIdentity();
  const noExport: ExportClient = {
    fetchPart: async (part) => ({ part, status: 0, body: undefined }),
  };
  app = await buildApp({
    config,
    store,
    oidc,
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
    logStream,
    now: () => CLOCK,
  });
});

const put = (payload: unknown) =>
  app.inject({ method: 'PUT', url: URL, headers, payload: payload as object });
const post = (path: string, payload?: unknown) =>
  app.inject({
    method: 'POST',
    url: `${URL}${path}`,
    headers,
    ...(payload ? { payload: payload as object } : {}),
  });

describe('AF21: phone number', () => {
  it("reads the status with the caller's own token and passes on only the known fields", async () => {
    identity.by.phone = {
      status: 200,
      body: {
        number: NUMBER,
        verified: false,
        verifiedAt: null,
        codeExpiresAt: SENT.expiresAt,
        x: 1,
      },
    };
    const res = await app.inject({ method: 'GET', url: URL, headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      number: NUMBER,
      verified: false,
      verifiedAt: null,
      codeExpiresAt: SENT.expiresAt,
    });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(identity.calls).toEqual([{ op: 'phone', token: 'access-own', args: [] }]);
    identity.by.phone = { status: 200, body: {} };
    expect((await app.inject({ method: 'GET', url: URL, headers: { cookie } })).statusCode).toBe(
      502,
    );
  });

  it('sets the number, answers when the code ends and may be asked again, and never logs the number', async () => {
    identity.by.setPhone = { status: 202, body: { ...SENT, extra: 'x' } };
    const res = await put({ number: ` ${NUMBER} ` });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual(SENT);
    expect(identity.calls).toEqual([{ op: 'setPhone', token: 'access-own', args: [NUMBER] }]);
    expect(lines.join('')).not.toContain(NUMBER.slice(1));
    identity.by.setPhone = { status: 202, body: {} };
    expect((await put({ number: NUMBER })).statusCode).toBe(502);
  });

  it('refuses what is not E.164, and extra fields, before calling identity', async () => {
    for (const payload of [
      {},
      { number: '' },
      { number: '0888000000' },
      { number: '+35988 800 0000' },
      { number: '+12345' },
      { number: '+1234567890123456' },
      { number: '+359abc000001' },
      { number: NUMBER, user: 'user-2' },
    ]) {
      const res = await put(payload);
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('validation_failed');
    }
    expect(identity.calls).toEqual([]);
  });

  it('relays the recent sign-in request, the throttles and the flag being off', async () => {
    for (const [status, code] of [
      [403, 'reauthentication_required'],
      [429, 'too_many_requests'],
      [404, 'not_found'],
      [400, 'invalid_phone'],
      [400, 'same_phone'],
    ] as const) {
      identity.by.setPhone = { status, body: { code } };
      const res = await put({ number: NUMBER });
      expect(res.statusCode).toBe(status);
      expect(res.json().code).toBe(code);
    }
    identity.by.resendPhoneCode = { status: 409, body: { code: 'no_pending_phone' } };
    expect((await post('/code')).json().code).toBe('no_pending_phone');
    identity.by.resendPhoneCode = { status: 429, body: { code: 'too_many_requests' } };
    expect((await post('/code')).statusCode).toBe(429);
  });

  it('asks for a new code and answers like the first one', async () => {
    identity.by.resendPhoneCode = { status: 202, body: SENT };
    const res = await post('/code');
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual(SENT);
    expect(identity.calls).toEqual([{ op: 'resendPhoneCode', token: 'access-own', args: [] }]);
  });

  it('confirms with the 6 digits, never logs the code and relays wrong code and attempts', async () => {
    identity.by.confirmPhone = {
      status: 200,
      body: { number: NUMBER, verified: true, verifiedAt: SENT.expiresAt, codeExpiresAt: null },
    };
    const res = await post('/confirm', { code: CODE });
    expect(res.statusCode).toBe(200);
    expect(res.json().verified).toBe(true);
    expect(identity.calls).toEqual([{ op: 'confirmPhone', token: 'access-own', args: [CODE] }]);
    expect(lines.join('')).not.toContain(CODE);
    for (const [status, code] of [
      [400, 'invalid_code'],
      [429, 'too_many_attempts'],
      [404, 'not_found'],
    ] as const) {
      identity.by.confirmPhone = { status, body: { code } };
      const refused = await post('/confirm', { code: CODE });
      expect(refused.statusCode).toBe(status);
      expect(refused.json().code).toBe(code);
    }
  });
});

describe('AF21: phone number, codes and removal', () => {
  it('refuses a code that is not 6 digits, and extra fields, before calling identity', async () => {
    for (const payload of [
      {},
      { code: '' },
      { code: '12345' },
      { code: '1234567' },
      { code: '12 456' },
      { code: 123456 },
      { code: CODE, number: NUMBER },
    ]) {
      expect((await post('/confirm', payload)).statusCode).toBe(400);
    }
    expect(identity.calls).toEqual([]);
  });

  it('removes the number', async () => {
    identity.by.removePhone = { status: 204, body: undefined };
    const res = await app.inject({ method: 'DELETE', url: URL, headers });
    expect(res.statusCode).toBe(204);
    expect(identity.calls).toEqual([{ op: 'removePhone', token: 'access-own', args: [] }]);
  });

  it('answers 502 when identity gives no answer and does not log the number', async () => {
    identity.by.setPhone = { status: 500, body: { detail: NUMBER } };
    const res = await put({ number: NUMBER });
    expect(res.statusCode).toBe(502);
    expect(JSON.stringify(res.json())).not.toContain(NUMBER);
    expect(lines.join('')).not.toContain(NUMBER.slice(1));
  });

  it('needs a session, and a change needs the CSRF header; no request names another person', async () => {
    expect((await app.inject({ method: 'GET', url: URL })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'PUT', url: URL, payload: { number: NUMBER } })).statusCode,
    ).toBe(401);
    for (const [method, url, payload] of [
      ['PUT', URL, { number: NUMBER }],
      ['DELETE', URL, undefined],
      ['POST', `${URL}/code`, undefined],
      ['POST', `${URL}/confirm`, { code: CODE }],
    ] as const) {
      const res = await app.inject({
        method,
        url,
        headers: { cookie },
        ...(payload ? { payload } : {}),
      });
      expect(res.statusCode).toBe(403);
    }
    expect(identity.calls).toEqual([]);
  });
});
