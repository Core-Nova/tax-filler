import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { IdentityDelegationClient } from '../src/clients/delegation.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { MemorySessionStore } from '../src/session.js';
import type { FilingClient, UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs } from './finishHarness.js';

const START = Date.parse('2026-11-30T10:00:00Z');
const GRANT = '6b0c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const CLIENT = '0f8fad5b-d9cb-469f-a165-70867728950e';
const INVITATION = '7f6c1b0e-6b0e-4f0e-9a52-0c1c2d3e4f50';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An unsigned JWT with the claims of an exchanged token (the BFF only reads it, identity signed the real one). */
const actingJwt = (marker: string) =>
  [
    b64({ alg: 'RS256' }),
    b64({
      sub: CLIENT,
      act: { sub: 'user-1' },
      scope: ['case:read', 'case:write'],
      tax_years: [2025],
      delegation_id: GRANT,
      grant_exp: Date.parse('2027-03-01T00:00:00Z') / 1000,
      jti: marker,
    }),
    'signature',
  ].join('.');

class FakeIdentity implements IdentityDelegationClient {
  calls: { op: string; args: unknown[] }[] = [];
  by: Record<string, UpstreamResponse | 'throw'> = {};
  exchanges = 0;

  private pick(op: string, ...args: unknown[]): Promise<UpstreamResponse> {
    this.calls.push({ op, args });
    const r = this.by[op];
    if (r === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(r ?? { status: 204, body: undefined });
  }
  list(token: string) {
    return this.pick('list', token);
  }
  invite(token: string, body: unknown) {
    return this.pick('invite', token, body);
  }
  cancelInvitation(token: string, id: string) {
    return this.pick('cancelInvitation', token, id);
  }
  accept(token: string, code: string) {
    return this.pick('accept', token, code);
  }
  revoke(token: string, id: string) {
    return this.pick('revoke', token, id);
  }
  exchange(subjectToken: string, grantId: string) {
    this.exchanges += 1;
    const answer = this.by.exchange ?? {
      status: 200,
      body: {
        access_token: actingJwt(`acting-${this.exchanges}`),
        token_type: 'Bearer',
        expires_in: 300,
        issued_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      },
    };
    this.calls.push({ op: 'exchange', args: [subjectToken, grantId] });
    if (answer === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(answer);
  }
}

/** filing-service fake that records the token each case call carried. */
const filingTokens: string[] = [];
const filing = {
  listCases: async (token: string) => {
    filingTokens.push(token);
    return { status: 200, body: { cases: [] } };
  },
} as unknown as FilingClient;

let app: FastifyInstance;
let identity: FakeIdentity;
let store: MemorySessionStore;
let now: number;
let lines: string[];
const config = loadConfig({ LOG_LEVEL: 'info' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };

beforeEach(async () => {
  now = START;
  lines = [];
  filingTokens.length = 0;
  store = new MemorySessionStore(() => now);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER', 'ACCOUNTANT'],
      accessToken: 'access-own',
      refreshToken: 'r',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  identity = new FakeIdentity();
  app = await buildApp({
    config,
    store,
    oidc,
    filing,
    documents: unusedDocs,
    delegation: {
      delegations: new DelegationService(identity),
      acting: new ActingService(identity, store, { idleSeconds: 1800, now: () => now }),
    },
    logStream: new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    }),
    now: () => now,
  });
});

const open = () => app.inject({ method: 'POST', url: `/api/v1/clients/${GRANT}/session`, headers });
const listCases = () => app.inject({ method: 'GET', url: '/api/v1/cases', headers });

describe('client side: invitations and grants', () => {
  it('passes a valid invitation on with the own token and refuses a bad one without calling identity', async () => {
    identity.by.invite = { status: 201, body: { id: INVITATION, status: 'open' } };
    const body = {
      email: 'accountant-1@example.test',
      scopes: ['case:read'],
      taxYears: [2025],
      lastDay: '2027-01-31',
    };
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/delegations/invitations',
      headers,
      payload: body,
    });
    expect(res.statusCode).toBe(201);
    expect(identity.calls).toEqual([{ op: 'invite', args: ['access-own', body] }]);

    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/delegations/invitations',
      headers,
      payload: { ...body, scopes: ['filing:submit'] },
    });
    expect(bad.statusCode).toBe(400);
    expect(identity.calls).toHaveLength(1);
  });

  it('relays identity refusals with their code, and revokes and cancels by id', async () => {
    identity.by.revoke = { status: 404, body: { code: 'grant_not_found' } };
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/delegations/${GRANT}`,
      headers,
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('grant_not_found');
    const cancel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/delegations/invitations/${INVITATION}`,
      headers,
    });
    expect(cancel.statusCode).toBe(204);
    expect(identity.calls.map((c) => c.op)).toEqual(['revoke', 'cancelInvitation']);
  });

  it('needs a session or token and a csrf token', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/delegations' })).statusCode).toBe(401);
    const noCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/delegations/invitations/accept',
      headers: { cookie: headers.cookie },
      payload: { code: 'c' },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(identity.calls).toEqual([]);
  });
});

describe('accountant side: accept and clients', () => {
  it('accepts with the code in the body and lists only active grants as clients', async () => {
    identity.by.accept = { status: 201, body: { id: GRANT } };
    const accepted = await app.inject({
      method: 'POST',
      url: '/api/v1/delegations/invitations/accept',
      headers,
      payload: { code: 'code-from-mail' },
    });
    expect(accepted.statusCode).toBe(201);
    expect(identity.calls[0]).toEqual({ op: 'accept', args: ['access-own', 'code-from-mail'] });

    identity.by.list = {
      status: 200,
      body: {
        given: [],
        invitations: [],
        held: [
          {
            id: GRANT,
            clientUserId: CLIENT,
            status: 'active',
            scopes: ['case:read'],
            taxYears: [2025],
            countries: ['BG'],
            expiresAt: 'x',
          },
          { id: INVITATION, clientUserId: CLIENT, status: 'revoked' },
        ],
      },
    };
    const clients = await app.inject({ method: 'GET', url: '/api/v1/clients', headers });
    expect(clients.json().clients).toEqual([
      {
        grantId: GRANT,
        clientUserId: CLIENT,
        scopes: ['case:read'],
        taxYears: [2025],
        countries: ['BG'],
        expiresAt: 'x',
      },
    ]);
  });
});

describe('acting as a client', () => {
  it('opens a client: case calls carry the acting token until the accountant switches back', async () => {
    const opened = await open();
    expect(opened.statusCode).toBe(200);
    expect(opened.json()).toMatchObject({
      grantId: GRANT,
      clientUserId: CLIENT,
      taxYears: [2025],
      grantExpiresAt: '2027-03-01T00:00:00.000Z',
    });
    expect(opened.body).not.toContain('acting-1');
    expect(identity.calls).toEqual([{ op: 'exchange', args: ['access-own', GRANT] }]);

    await listCases();
    expect(filingTokens).toEqual([actingJwt('acting-1')]);
    const me = await app.inject({ method: 'GET', url: '/api/v1/me', headers });
    expect(me.json().acting).toMatchObject({ grantId: GRANT, clientUserId: CLIENT });
    // delegation routes keep the accountant's own token
    await app.inject({ method: 'GET', url: '/api/v1/delegations', headers });
    expect(identity.calls.at(-1)).toEqual({ op: 'list', args: ['access-own'] });

    const back = await app.inject({
      method: 'DELETE',
      url: `/api/v1/clients/${GRANT}/session`,
      headers,
    });
    expect(back.statusCode).toBe(204);
    await listCases();
    expect(filingTokens.at(-1)).toBe('access-own');
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/me', headers })).json().acting,
    ).toBeNull();
    expect(lines.join('')).not.toContain('acting-1');
  });

  it('exchanges again near the end of the acting token, and a revoked grant ends acting with grant_expired', async () => {
    await open();
    now = START + 290_000;
    await listCases();
    expect(identity.exchanges).toBe(2);
    expect(filingTokens).toEqual([actingJwt('acting-2')]);

    now = START + 590_000;
    identity.by.exchange = {
      status: 400,
      body: { error: 'invalid_grant', error_description: 'grant_expired' },
    };
    const refused = await listCases();
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('grant_expired');
    delete identity.by.exchange;
    await listCases();
    expect(filingTokens.at(-1)).toBe('access-own');
  });

  it('maps refused and failed exchanges to stable codes and keeps nothing', async () => {
    identity.by.exchange = {
      status: 400,
      body: { error: 'invalid_grant', error_description: 'not_found' },
    };
    expect((await open()).json().code).toBe('grant_not_found');
    identity.by.exchange = {
      status: 400,
      body: { error: 'temporarily_unavailable', error_description: 'audit_unavailable' },
    };
    expect((await open()).statusCode).toBe(503);
    identity.by.exchange = 'throw';
    expect((await open()).statusCode).toBe(502);
    expect(await store.getActing('sess-1')).toBeUndefined();
  });

  it('acting needs a browser session: a bearer caller is refused', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/clients/${GRANT}/session`,
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('session_required');
    expect(identity.exchanges).toBe(0);
  });

  it('deleting the session deletes the acting context', async () => {
    await open();
    await store.delete('sess-1');
    expect(await store.getActing('sess-1')).toBeUndefined();
  });
});
