import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { IdentityPortalInviteClient } from '../src/clients/portalInvite.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import type { OidcClient, TokenSet } from '../src/oidc.js';
import { firmClaimsOf, portalClaimsOf } from '../src/services/firmClaims.js';
import { PortalInviteService } from '../src/services/portalInvite.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc as baseOidc, unusedDocs, unusedFiling } from './finishHarness.js';

const START = Date.parse('2026-12-01T10:00:00Z');
const CODE = 'invite-code-aaaaaaaaaaaaaaaa';
const JOINED = { firmId: 'firm-1', portalAccessId: 'access-1' };
const contactOf = (active: boolean) => ({
  status: 200,
  body: { items: [{ firmId: 'firm-1', name: 'Sample', roles: ['contact'], active }] },
});
const NO_FIRM = { status: 200, body: { items: [] } };

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
/** An unsigned JWT: the BFF only reads the claims of a token identity signed. */
const jwt = (claims: Record<string, unknown>) =>
  [b64({ alg: 'RS256' }), b64(claims), 'sig'].join('.');

class FakeInvites implements IdentityPortalInviteClient {
  calls: { token: string; code: string }[] = [];
  answer: UpstreamResponse | 'throw' = { status: 201, body: JOINED };
  /** Answers of the firm list, the last one repeated. */
  lists: UpstreamResponse[] = [contactOf(true)];
  asked = 0;
  accept(token: string, code: string) {
    this.calls.push({ token, code });
    if (this.answer === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(this.answer);
  }
  firms() {
    this.asked += 1;
    return Promise.resolve(this.lists[Math.min(this.asked, this.lists.length) - 1]!);
  }
}

const config = loadConfig({ LOG_LEVEL: 'info' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };
const url = '/api/v1/portal-invitations/accept';

let app: FastifyInstance;
let invites: FakeInvites;
let store: MemorySessionStore;
let refreshes: string[];
let refreshFails: 'no' | 'oauth';
let lines: string[];
let slept: number[];

beforeEach(async () => {
  refreshes = [];
  refreshFails = 'no';
  lines = [];
  slept = [];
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
  invites = new FakeInvites();
  const oidc: OidcClient = {
    ...baseOidc,
    refresh: async (refreshToken): Promise<TokenSet> => {
      refreshes.push(refreshToken);
      if (refreshFails === 'oauth') throw new Error('invalid_grant');
      return {
        accessToken: jwt({ sub: 'user-1', ws: 'firm-1', ws_roles: ['contact'] }),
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
    portalInvite: {
      invites: new PortalInviteService(invites, {
        attempts: 4,
        intervalMs: 1000,
        sleep: async (ms) => {
          slept.push(ms);
        },
      }),
    },
    logStream: new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    }),
    now: () => START,
  });
});

const accept = (body: unknown = { code: CODE }, h: Record<string, string> = headers) =>
  app.inject({ method: 'POST', url, headers: h, payload: body as object });

describe('POST /api/v1/portal-invitations/accept', () => {
  it('waits until the person is a contact, then renews the session so the token opens the portal', async () => {
    invites.lists = [NO_FIRM, { status: 503, body: {} }, contactOf(true)];
    const res = await accept();
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      firmId: 'firm-1',
      ready: true,
      active: true,
      tokenRefreshed: true,
    });
    expect(invites.calls).toHaveLength(1);
    expect(invites.calls[0]!.code).toBe(CODE);
    expect(slept).toEqual([1000, 1000]);
    expect(refreshes).toEqual(['refresh-0']);
    const stored = await store.get('sess-1');
    expect(portalClaimsOf(stored!.accessToken)).toEqual({ accountId: 'user-1', firmId: 'firm-1' });
    expect(firmClaimsOf(stored!.accessToken)).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('says not ready after a bounded wait, also when the person is only a member there', async () => {
    invites.lists = [
      { status: 200, body: { items: [{ firmId: 'firm-1', roles: ['reviewer'], active: true }] } },
    ];
    const res = await accept();
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      firmId: 'firm-1',
      ready: false,
      active: false,
      tokenRefreshed: false,
    });
    expect(invites.asked).toBe(4);
    expect(slept).toHaveLength(3);
    expect(refreshes).toEqual([]);
  });

  it('leaves the session alone when another firm stays the active one', async () => {
    invites.lists = [contactOf(false)];
    const res = await accept();
    expect(res.json()).toMatchObject({ ready: true, active: false, tokenRefreshed: false });
    expect(refreshes).toEqual([]);
  });

  it('keeps the acceptance when the renewal fails, and does not renew for a bearer caller', async () => {
    refreshFails = 'oauth';
    expect((await accept()).json()).toMatchObject({ ready: true, tokenRefreshed: false });
    refreshes = [];
    const res = await accept({ code: CODE }, { authorization: 'Bearer access-1' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ ready: true, active: true, tokenRefreshed: false });
    expect(refreshes).toEqual([]);
  });

  it('answers 404 invitation_not_found and 409 already_member as identity does, without renewing', async () => {
    invites.answer = { status: 404, body: { code: 'invitation_not_found' } };
    let res = await accept();
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('invitation_not_found');
    invites.answer = { status: 409, body: { code: 'already_member' } };
    res = await accept();
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('already_member');
    expect(refreshes).toEqual([]);
  });

  it('answers 403 permission_missing for a refusal and 502 when identity does not answer', async () => {
    invites.answer = { status: 403, body: { code: 'permission_missing' } };
    expect((await accept()).statusCode).toBe(403);
    invites.answer = 'throw';
    expect((await accept()).statusCode).toBe(502);
  });

  it('needs a sign-in, the CSRF header and a code of bounded size', async () => {
    expect((await accept({ code: CODE }, {})).statusCode).toBe(401);
    expect((await accept({ code: CODE }, { cookie: headers.cookie })).statusCode).toBe(403);
    expect((await accept({})).statusCode).toBe(400);
    expect((await accept({ code: 'x'.repeat(201) })).statusCode).toBe(400);
    expect((await accept({ code: CODE, extra: 1 })).statusCode).toBe(400);
    expect(invites.calls).toHaveLength(0);
  });

  it('never writes the code into the log', async () => {
    await accept();
    expect(lines.join('')).not.toContain(CODE);
  });
});
