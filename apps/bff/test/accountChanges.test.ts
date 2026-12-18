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
const PASSWORD_URL = '/api/v1/account/password';
const EMAIL_URL = '/api/v1/account/email-change';
const CONFIRM_URL = '/api/v1/account/email-change/confirm';
const NEW_ADDRESS = 'new-address@example.test';
const LINK_TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';

type ChangeOps = 'changePassword' | 'requestEmailChange' | 'confirmEmailChange';

class FakeIdentity implements Pick<IdentityAccountClient, ChangeOps> {
  calls: { op: string; args: unknown[] }[] = [];
  by: Partial<Record<ChangeOps, UpstreamResponse>> = {};
  private pick(op: ChangeOps, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, args });
    return Promise.resolve(this.by[op] ?? { status: 200, body: { ended: [] } });
  }
  changePassword(_t: string, newPassword: string) {
    return this.pick('changePassword', newPassword);
  }
  requestEmailChange(_t: string, email: string) {
    return this.pick('requestEmailChange', email);
  }
  confirmEmailChange(_t: string, linkToken: string) {
    return this.pick('confirmEmailChange', linkToken);
  }
}

let app: FastifyInstance;
let identity: FakeIdentity;
let store: MemorySessionStore;
let lines: string[];
const config = loadConfig({ LOG_LEVEL: 'info' });
const cookie = `${sessionCookieName(config)}=sess-1`;
const headers = { cookie, 'x-csrf-token': CSRF };

async function session(id: string, userId: string, sid?: string, csrf = `csrf-${id}`) {
  await store.set(
    {
      id,
      userId,
      roles: ['TAX_USER'],
      accessToken: `access-${id}`,
      refreshToken: 'r',
      accessExpiresAt: CLOCK + 600_000,
      csrfToken: csrf,
      createdAt: CLOCK,
      lastSeenAt: CLOCK,
      ...(sid ? { sid } : {}),
    },
    1800,
  );
}

beforeEach(async () => {
  lines = [];
  const logStream = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  store = new MemorySessionStore(() => CLOCK);
  await session('sess-1', 'user-1', 'sid-desktop', CSRF);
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

const post = (url: string, payload: unknown) =>
  app.inject({ method: 'POST', url, headers, payload: payload as object });

describe('G17a: change password', () => {
  it('passes the new password on, ends the BFF sessions of the other devices and keeps this one', async () => {
    await session('phone', 'user-1', 'sid-phone');
    await session('stranger', 'user-2', 'sid-phone');
    identity.by.changePassword = { status: 200, body: { ended: ['sid-phone'] } };
    const res = await post(PASSWORD_URL, { newPassword: 'a much longer passphrase 42' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ended: 1 });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(identity.calls).toEqual([
      { op: 'changePassword', args: ['a much longer passphrase 42'] },
    ]);
    expect(await store.get('phone')).toBeUndefined();
    expect(await store.get('stranger')).toBeDefined();
    expect(await store.get('sess-1')).toBeDefined();
    expect(lines.join('')).not.toContain('a much longer passphrase 42');
  });

  it('passes identity refusals on and ends nothing', async () => {
    await session('phone', 'user-1', 'sid-phone');
    for (const [status, code] of [
      [403, 'reauthentication_required'],
      [400, 'weak_password'],
      [409, 'no_password'],
    ] as const) {
      identity.by.changePassword = { status, body: { code } };
      const res = await post(PASSWORD_URL, { newPassword: 'x' });
      expect(res.statusCode).toBe(status);
      expect(res.json().code).toBe(code);
    }
    identity.by.changePassword = { status: 200, body: { ended: [7] } };
    expect((await post(PASSWORD_URL, { newPassword: 'x' })).statusCode).toBe(502);
    expect(await store.get('phone')).toBeDefined();
  });

  it('refuses a missing, empty or oversized password and extra fields before calling identity', async () => {
    for (const payload of [
      {},
      { newPassword: '' },
      { newPassword: 'x'.repeat(129) },
      { newPassword: 'x', password: 'y' },
    ]) {
      expect((await post(PASSWORD_URL, payload)).statusCode).toBe(400);
    }
    expect(identity.calls).toEqual([]);
  });

  it('needs a session and the CSRF header', async () => {
    const payload = { newPassword: 'x' };
    expect((await app.inject({ method: 'POST', url: PASSWORD_URL, payload })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'POST', url: PASSWORD_URL, headers: { cookie }, payload }))
        .statusCode,
    ).toBe(403);
    expect(identity.calls).toEqual([]);
  });
});

describe('G17a: change e-mail', () => {
  it('asks identity for the link with the trimmed address and answers only status and expiry', async () => {
    identity.by.requestEmailChange = {
      status: 202,
      body: { status: 'verification_sent', expiresAt: '2026-12-19T10:00:00Z', extra: 'x' },
    };
    const res = await post(EMAIL_URL, { email: `  ${NEW_ADDRESS} ` });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ status: 'verification_sent', expiresAt: '2026-12-19T10:00:00Z' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(identity.calls).toEqual([{ op: 'requestEmailChange', args: [NEW_ADDRESS] }]);
    expect(lines.join('')).not.toContain(NEW_ADDRESS);
  });

  it('passes refusals on and turns an odd answer into 502', async () => {
    identity.by.requestEmailChange = { status: 403, body: { code: 'reauthentication_required' } };
    const refused = await post(EMAIL_URL, { email: NEW_ADDRESS });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('reauthentication_required');
    identity.by.requestEmailChange = { status: 429, body: { code: 'too_many_requests' } };
    expect((await post(EMAIL_URL, { email: NEW_ADDRESS })).statusCode).toBe(429);
    identity.by.requestEmailChange = { status: 202, body: {} };
    expect((await post(EMAIL_URL, { email: NEW_ADDRESS })).statusCode).toBe(502);
  });

  it('refuses a missing, malformed or oversized address and extra fields before calling identity', async () => {
    for (const payload of [
      {},
      { email: 'not an address' },
      { email: `${'a'.repeat(250)}@example.test` },
      { email: NEW_ADDRESS, password: 'x' },
    ]) {
      expect((await post(EMAIL_URL, payload)).statusCode).toBe(400);
    }
    expect(identity.calls).toEqual([]);
  });

  it('a confirmation ends the BFF sessions of the other devices and never logs the token', async () => {
    await session('phone', 'user-1', 'sid-phone');
    identity.by.confirmEmailChange = { status: 200, body: { ended: ['sid-phone'] } };
    const res = await post(CONFIRM_URL, { token: LINK_TOKEN });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ended: 1 });
    expect(identity.calls).toEqual([{ op: 'confirmEmailChange', args: [LINK_TOKEN] }]);
    expect(await store.get('phone')).toBeUndefined();
    expect(await store.get('sess-1')).toBeDefined();
    expect(lines.join('')).not.toContain(LINK_TOKEN);
  });

  it('passes a refused confirmation on and refuses a malformed token before calling identity', async () => {
    identity.by.confirmEmailChange = { status: 400, body: { code: 'invalid_token' } };
    const refused = await post(CONFIRM_URL, { token: LINK_TOKEN });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().code).toBe('invalid_token');
    identity.calls = [];
    for (const payload of [{}, { token: '' }, { token: 'a b' }, { token: 'x'.repeat(201) }]) {
      expect((await post(CONFIRM_URL, payload)).statusCode).toBe(400);
    }
    expect(identity.calls).toEqual([]);
  });
});
