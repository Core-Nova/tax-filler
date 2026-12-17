import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type {
  BillingSlotsClient,
  ClientClaimInput,
  IdentityManagedClientsClient,
  IdentityWorkspaceDirectoryClient,
  ManagedClientInput,
  SlotQuery,
} from '../src/clients/accountantWorkspaces.js';
import type {
  IdentityCustodianClient,
  IdentityDelegationClient,
} from '../src/clients/delegation.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import {
  AccountantWorkspaceService,
  ClientClaimService,
  IdentityManagedClients,
} from '../src/services/accountantWorkspaces.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { MemorySessionStore } from '../src/session.js';
import type { FilingClient, UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs } from './finishHarness.js';

const START = Date.parse('2026-12-17T10:00:00Z');
const OWN = '1d0e5f3a-2b4c-4d6e-8f10-111213141516';
const FIRM = '3f2b8c1e-9d4a-4c55-8a10-5b7e2d9c6f01';
const TAXPAYER = '0f8fad5b-d9cb-469f-a165-70867728950e';
const GRANT = '6b0c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An unsigned JWT with the claims of a custodian token (AC05): no grant claims, `ws` the workspace. */
const custodianJwt = (marker: string) =>
  [
    b64({ alg: 'RS256' }),
    b64({
      sub: TAXPAYER,
      act: { sub: 'user-1', tier: 'accountant' },
      ws: OWN,
      scope: ['case:read', 'case:write'],
      jti: marker,
    }),
    'signature',
  ].join('.');

const grantJwt = [
  b64({ alg: 'RS256' }),
  b64({ sub: TAXPAYER, act: { sub: 'user-1' }, delegation_id: GRANT, tax_years: [2025] }),
  'signature',
].join('.');

const tokenAnswer = (token: string): UpstreamResponse => ({
  status: 200,
  body: { access_token: token, token_type: 'Bearer', expires_in: 300 },
});

/** identity-service: the workspace directory and both exchanges, recording every call. */
class FakeIdentity
  implements IdentityWorkspaceDirectoryClient, IdentityDelegationClient, IdentityCustodianClient
{
  calls: { op: string; args: unknown[] }[] = [];
  by: Record<string, UpstreamResponse | 'throw'> = {};
  custodianExchanges = 0;

  private pick(op: string, fallback: UpstreamResponse, ...args: unknown[]) {
    this.calls.push({ op, args });
    const r = this.by[op] ?? fallback;
    if (r === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(r);
  }
  list(token: string) {
    return this.pick(
      'list',
      {
        status: 200,
        body: {
          items: [
            {
              id: OWN,
              kind: 'solo',
              name: null,
              roles: ['owner'],
              createdAt: '2026-12-01T00:00:00Z',
              active: true,
            },
            { id: FIRM, kind: 'firm', name: 'Firm A', roles: ['partner'], active: false },
            { id: 'x', kind: 'team', name: 'Unknown kind', roles: [], active: false },
          ],
        },
      },
      token,
    );
  }
  get(token: string, workspaceId: string) {
    return this.pick(
      'get',
      { status: 200, body: { id: workspaceId, kind: 'solo', name: null, roles: ['owner'] } },
      token,
      workspaceId,
    );
  }
  invite() {
    return Promise.reject(new Error('not used'));
  }
  cancelInvitation() {
    return Promise.reject(new Error('not used'));
  }
  accept() {
    return Promise.reject(new Error('not used'));
  }
  revoke() {
    return Promise.reject(new Error('not used'));
  }
  exchange(subjectToken: string, grantId: string) {
    return this.pick('exchange', tokenAnswer(grantJwt), subjectToken, grantId);
  }
  exchangeCustodian(subjectToken: string, taxpayerId: string, workspaceId: string) {
    this.custodianExchanges += 1;
    return this.pick(
      'custodian',
      tokenAnswer(custodianJwt(`custody-${this.custodianExchanges}`)),
      subjectToken,
      taxpayerId,
      workspaceId,
    );
  }
}

class FakeBilling implements BillingSlotsClient {
  calls: { token: string; workspaceId: string; query: SlotQuery }[] = [];
  answer: UpstreamResponse = {
    status: 200,
    body: { season: 2025, used: 3, limit: 10, held: true, internal: 'x' },
  };
  slots(token: string, workspaceId: string, query: SlotQuery) {
    this.calls.push({ token, workspaceId, query });
    return Promise.resolve(this.answer);
  }
}

const CLIENT = {
  taxpayerId: TAXPAYER,
  workspaceId: OWN,
  displayName: 'Client A',
  status: 'active',
  invited: false,
  createdAt: '2026-12-17T09:00:00Z',
  archivedAt: null,
  claimedAt: null,
};

/** identity-service's managed clients (AC06), recording every call; answers by operation. */
class FakeManagedClients implements IdentityManagedClientsClient {
  calls: { op: string; args: unknown[] }[] = [];
  by: Record<string, UpstreamResponse | 'throw'> = {};

  private pick(op: string, fallback: UpstreamResponse, ...args: unknown[]) {
    this.calls.push({ op, args });
    const r = this.by[op] ?? fallback;
    if (r === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(r);
  }
  list(token: string, workspaceId: string) {
    const items = [
      { ...CLIENT, internal: 'x' },
      { taxpayerId: 'x', status: 'gone' },
    ];
    return this.pick('list', { status: 200, body: { items } }, token, workspaceId);
  }
  create(token: string, workspaceId: string, body: ManagedClientInput) {
    return this.pick('create', { status: 201, body: CLIENT }, token, workspaceId, body);
  }
  setArchived(token: string, workspaceId: string, taxpayerId: string, archived: boolean) {
    const status = archived ? 'archived' : 'active';
    return this.pick(
      archived ? 'archive' : 'unarchive',
      { status: 200, body: { ...CLIENT, status } },
      token,
      workspaceId,
      taxpayerId,
    );
  }
  invite(token: string, workspaceId: string, taxpayerId: string, email: string) {
    const body = { ...CLIENT, invited: true };
    return this.pick('invite', { status: 202, body }, token, workspaceId, taxpayerId, email);
  }
  claim(input: ClientClaimInput) {
    const body = { status: 'claimed', accountId: TAXPAYER, grantId: GRANT };
    return this.pick('claim', { status: 201, body }, input);
  }
}

const filingTokens: string[] = [];
const filing = {
  listCases: async (token: string) => {
    filingTokens.push(token);
    return { status: 200, body: { cases: [] } };
  },
} as unknown as FilingClient;

const config = loadConfig({ LOG_LEVEL: 'info' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1`, 'x-csrf-token': CSRF };

let app: FastifyInstance;
let identity: FakeIdentity;
let billing: FakeBilling;
let managed: FakeManagedClients;
let store: MemorySessionStore;
let now: number;
let lines: string[];
let clientsOn: boolean;

beforeEach(async () => {
  now = START;
  lines = [];
  clientsOn = true;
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
  billing = new FakeBilling();
  managed = new FakeManagedClients();
  const acting = new ActingService(identity, store, {
    idleSeconds: 1800,
    now: () => now,
    custodian: identity,
  });
  app = await buildApp({
    config,
    store,
    oidc,
    filing,
    documents: unusedDocs,
    delegation: { delegations: new DelegationService(identity), acting },
    accountantWorkspaces: {
      workspaces: new AccountantWorkspaceService(
        identity,
        billing,
        acting,
        new IdentityManagedClients(managed),
        {
          clientsEnabled: async () => clientsOn,
        },
      ),
      claims: new ClientClaimService(managed),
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

const clientUrl = (suffix: string) => `/api/v1/workspaces/${OWN}/clients/${TAXPAYER}/${suffix}`;
const switchTo = () => app.inject({ method: 'POST', url: clientUrl('switch'), headers });
const switchBack = () =>
  app.inject({ method: 'POST', url: '/api/v1/workspaces/switch-back', headers });
const listCases = () => app.inject({ method: 'GET', url: '/api/v1/cases', headers });

describe('workspace directory', () => {
  it('lists the workspaces with the own token, narrowed and without unknown kinds', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/workspaces', headers });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({
      items: [
        { id: OWN, kind: 'solo', name: null, roles: ['owner'], active: true },
        { id: FIRM, kind: 'firm', name: 'Firm A', roles: ['partner'], active: false },
      ],
    });
    expect(identity.calls).toEqual([{ op: 'list', args: ['access-own'] }]);
  });

  it('reads one workspace; a malformed id is 404 without a call, identity refusals pass', async () => {
    const one = await app.inject({ method: 'GET', url: `/api/v1/workspaces/${OWN}`, headers });
    expect(one.json()).toEqual({
      id: OWN,
      kind: 'solo',
      name: null,
      roles: ['owner'],
      active: false,
    });

    const bad = await app.inject({ method: 'GET', url: '/api/v1/workspaces/nope', headers });
    expect(bad.statusCode).toBe(404);
    expect(bad.json().code).toBe('workspace_not_found');
    expect(identity.calls).toHaveLength(1);

    identity.by.get = { status: 404, body: { code: 'workspace_not_found' } };
    const other = await app.inject({ method: 'GET', url: `/api/v1/workspaces/${FIRM}`, headers });
    expect(other.statusCode).toBe(404);
    expect(other.json().code).toBe('workspace_not_found');

    identity.by.list = 'throw';
    const down = await app.inject({ method: 'GET', url: '/api/v1/workspaces', headers });
    expect(down.statusCode).toBe(502);
  });

  it('needs a signed-in caller', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/workspaces' });
    expect(res.statusCode).toBe(401);
    expect(identity.calls).toHaveLength(0);
  });
});

describe('slots', () => {
  it('forwards the own token and the season to billing and keeps only the counts', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/workspaces/${OWN}/slots?season=2025&taxpayerId=${TAXPAYER}`,
      headers,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ season: 2025, used: 3, limit: 10, held: true });
    expect(billing.calls).toEqual([
      { token: 'access-own', workspaceId: OWN, query: { season: 2025, taxpayerId: TAXPAYER } },
    ]);
  });

  it('refuses a bad query, and passes billing 404 (flag off) and tier_required through', async () => {
    for (const q of ['', '?season=1999', '?season=2025&taxpayerId=x', '?season=2025&extra=1']) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/workspaces/${OWN}/slots${q}`,
        headers,
      });
      expect(res.statusCode).toBe(400);
    }
    expect(billing.calls).toHaveLength(0);

    billing.answer = { status: 404, body: { code: 'not_found' } };
    const off = await app.inject({
      method: 'GET',
      url: `/api/v1/workspaces/${OWN}/slots?season=2025`,
      headers,
    });
    expect(off.statusCode).toBe(404);
    expect(off.json().code).toBe('not_found');

    billing.answer = { status: 403, body: { code: 'tier_required' } };
    const personal = await app.inject({
      method: 'GET',
      url: `/api/v1/workspaces/${OWN}/slots?season=2025`,
      headers,
    });
    expect(personal.statusCode).toBe(403);
    expect(personal.json().code).toBe('tier_required');
  });
});

const clientCalls = [
  { method: 'GET' as const, url: `/api/v1/workspaces/${OWN}/clients` },
  {
    method: 'POST' as const,
    url: `/api/v1/workspaces/${OWN}/clients`,
    payload: { displayName: 'A client' },
  },
  { method: 'POST' as const, url: clientUrl('invite'), payload: { email: 'c@example.test' } },
  { method: 'POST' as const, url: clientUrl('archive'), payload: {} },
  { method: 'POST' as const, url: clientUrl('unarchive'), payload: {} },
  { method: 'GET' as const, url: clientUrl('export') },
];

describe('managed clients (AC06)', () => {
  it("lists from identity with the caller's own token, narrowed to the contract", async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/workspaces/${OWN}/clients`,
      headers,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const view = { ...CLIENT } as Partial<typeof CLIENT>;
    delete view.workspaceId;
    expect(res.json()).toEqual({ items: [view] });
    expect(managed.calls).toEqual([{ op: 'list', args: ['access-own', OWN] }]);
  });

  it('creates, invites, archives and brings back through identity', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${OWN}/clients`,
      headers,
      payload: { displayName: 'Client A', email: 'client-a@example.test' },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().taxpayerId).toBe(TAXPAYER);
    const plain = await app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${OWN}/clients`,
      headers,
      payload: { displayName: 'Client B' },
    });
    expect(plain.statusCode).toBe(201);
    const invited = await app.inject({
      method: 'POST',
      url: clientUrl('invite'),
      headers,
      payload: { email: 'client-a@example.test' },
    });
    expect(invited.statusCode).toBe(202);
    expect(invited.json().invited).toBe(true);
    const archived = await app.inject({ method: 'POST', url: clientUrl('archive'), headers });
    expect(archived.json().status).toBe('archived');
    const back = await app.inject({
      method: 'POST',
      url: clientUrl('unarchive'),
      headers,
      payload: {},
    });
    expect(back.json().status).toBe('active');
    expect(managed.calls).toEqual([
      {
        op: 'create',
        args: ['access-own', OWN, { displayName: 'Client A', email: 'client-a@example.test' }],
      },
      { op: 'create', args: ['access-own', OWN, { displayName: 'Client B' }] },
      { op: 'invite', args: ['access-own', OWN, TAXPAYER, 'client-a@example.test'] },
      { op: 'archive', args: ['access-own', OWN, TAXPAYER] },
      { op: 'unarchive', args: ['access-own', OWN, TAXPAYER] },
    ]);
    // neither the label nor the address reaches the log
    expect(lines.join('')).not.toContain('client-a@example.test');
    expect(lines.join('')).not.toContain('Client A');
  });
});

describe('managed clients (AC06): refusals and the flag', () => {
  it("passes identity's refusals on and turns its failures into 502", async () => {
    managed.by.create = { status: 403, body: { code: 'permission_missing' } };
    managed.by.list = { status: 404, body: { code: 'workspace_not_found' } };
    managed.by.invite = { status: 409, body: { code: 'client_claimed' } };
    managed.by.archive = 'throw';
    managed.by.unarchive = { status: 200, body: { taxpayerId: TAXPAYER } };
    const expected: [number, string][] = [
      [404, 'workspace_not_found'],
      [403, 'permission_missing'],
      [409, 'client_claimed'],
      [502, 'upstream_error'],
      [502, 'upstream_error'],
    ];
    for (const [i, call] of clientCalls.slice(0, 5).entries()) {
      const res = await app.inject({ ...call, headers });
      expect([res.statusCode, res.json().code], call.url).toEqual(expected[i]);
    }
  });

  it("still answers 501 for a client's export", async () => {
    const res = await app.inject({ method: 'GET', url: clientUrl('export'), headers });
    expect(res.statusCode).toBe(501);
    expect(res.json().code).toBe('not_implemented');
  });

  it('answers 404 while the flag is off, whatever the body', async () => {
    clientsOn = false;
    for (const call of [...clientCalls, { method: 'POST' as const, url: clientUrl('switch') }]) {
      const res = await app.inject({ ...call, payload: { junk: true }, headers });
      expect(res.statusCode, call.url).toBe(404);
      expect(res.json().code).toBe('not_found');
    }
    expect(identity.custodianExchanges).toBe(0);
    expect(managed.calls).toEqual([]);
  });

  it('checks bodies strictly and ids before anything else', async () => {
    const bodies = [
      { url: `/api/v1/workspaces/${OWN}/clients`, payload: { displayName: '' } },
      { url: `/api/v1/workspaces/${OWN}/clients`, payload: { displayName: 'A', extra: 1 } },
      { url: clientUrl('invite'), payload: { email: 'not-an-address' } },
      { url: clientUrl('archive'), payload: { reason: 'x' } },
      { url: clientUrl('unarchive'), payload: { reason: 'x' } },
      { url: `/api/v1/workspaces/${OWN}/clients`, payload: { displayName: 'A', email: 'no' } },
    ];
    for (const b of bodies) {
      const res = await app.inject({ method: 'POST', ...b, headers });
      expect(res.statusCode, b.url).toBe(400);
      expect(res.json().code).toBe('validation_failed');
    }
    const badWorkspace = await app.inject({
      method: 'GET',
      url: '/api/v1/workspaces/nope/clients',
      headers,
    });
    expect(badWorkspace.json().code).toBe('workspace_not_found');
    const badClient = await app.inject({
      method: 'GET',
      url: `/api/v1/workspaces/${OWN}/clients/nope/export`,
      headers,
    });
    expect(badClient.statusCode).toBe(404);
    expect(badClient.json().code).toBe('client_not_found');
  });

  it('refuses a changing call without the CSRF token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${OWN}/clients`,
      headers: { cookie: headers.cookie },
      payload: { displayName: 'A client' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('csrf_token_invalid');
  });
});

const claim = (payload: unknown, extra: Record<string, string> = {}) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/auth/client-claims/accept',
    headers: extra,
    payload: payload as Record<string, unknown>,
  });

const claimBody = {
  code: 'code-1',
  email: 'client-a@example.test',
  password: 'correct horse battery',
  acceptTerms: true,
};

describe('claiming a managed taxpayer (AC06)', () => {
  const body = claimBody;

  it('is public: no session or CSRF token, the platform gives the consent channel', async () => {
    const res = await claim(body, { 'x-client-platform': 'ios' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ status: 'claimed' });
    expect(managed.calls).toEqual([{ op: 'claim', args: [{ ...body, channel: 'app' }] }]);
    await claim(body);
    expect(managed.calls[1]?.args).toEqual([{ ...body, channel: 'web' }]);
    expect(lines.join('')).not.toContain('client-a@example.test');
    expect(lines.join('')).not.toContain('code-1');
  });

  it("passes the refusals on; identity's 404 (also with its flag off) is claim_not_found", async () => {
    const cases: [UpstreamResponse | 'throw', number, string][] = [
      [{ status: 404, body: { code: 'not_found' } }, 404, 'claim_not_found'],
      [{ status: 409, body: { code: 'account_exists' } }, 409, 'account_exists'],
      [{ status: 400, body: { code: 'weak_password' } }, 400, 'weak_password'],
      [{ status: 400, body: { code: 'something_else' } }, 502, 'upstream_error'],
      [{ status: 500, body: {} }, 502, 'upstream_error'],
      ['throw', 502, 'upstream_error'],
    ];
    for (const [answer, status, code] of cases) {
      managed.by.claim = answer;
      const res = await claim(body);
      expect([res.statusCode, res.json().code]).toEqual([status, code]);
    }
  });

  it('checks the body before calling identity', async () => {
    for (const bad of [{ ...body, email: 'no' }, { ...body, extra: 1 }, { code: 'c' }]) {
      const res = await claim(bad);
      expect(res.statusCode).toBe(400);
    }
    expect(managed.calls).toEqual([]);
  });
});

describe('switching to a managed client', () => {
  it('exchanges as custodian; case calls carry that token until switch-back', async () => {
    const res = await switchTo();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      grantId: null,
      kind: 'custody',
      workspaceId: OWN,
      clientUserId: TAXPAYER,
      grantExpiresAt: null,
      taxYears: [],
    });
    expect(res.body).not.toContain('custody-1');
    expect(identity.calls).toEqual([{ op: 'custodian', args: ['access-own', TAXPAYER, OWN] }]);

    await listCases();
    expect(filingTokens).toEqual([custodianJwt('custody-1')]);
    const me = await app.inject({ method: 'GET', url: '/api/v1/me', headers });
    expect(me.json().acting).toMatchObject({ kind: 'custody', workspaceId: OWN });
    // workspace routes keep the accountant's own token
    await app.inject({ method: 'GET', url: '/api/v1/workspaces', headers });
    expect(identity.calls.at(-1)).toEqual({ op: 'list', args: ['access-own'] });
    // the grant switch-back of another grant leaves custody alone
    await app.inject({ method: 'DELETE', url: `/api/v1/clients/${GRANT}/session`, headers });
    expect(await store.getActing('sess-1')).toBeDefined();

    const back = await switchBack();
    expect(back.statusCode).toBe(204);
    await listCases();
    expect(filingTokens.at(-1)).toBe('access-own');
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/me', headers })).json().acting,
    ).toBeNull();
    expect(lines.join('')).not.toContain('custody-1');
    // the BFF's own lines name the accountant only (request URLs carry ids, as on every route)
    const own = lines.filter((l) => !l.includes('"req":'));
    expect(own.join('')).not.toContain(TAXPAYER);
  });

  it('renews with the custodian exchange near the end, and a refusal ends acting', async () => {
    await switchTo();
    now = START + 290_000;
    await listCases();
    expect(identity.custodianExchanges).toBe(2);
    expect(filingTokens).toEqual([custodianJwt('custody-2')]);

    now = START + 590_000;
    identity.by.custodian = {
      status: 400,
      body: { error: 'invalid_grant', error_description: 'workspace_mismatch' },
    };
    const refused = await listCases();
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('workspace_mismatch');
    expect(await store.getActing('sess-1')).toBeUndefined();
    await listCases();
    expect(filingTokens.at(-1)).toBe('access-own');
  });

  it('maps identity refusals to stable problems and keeps nothing', async () => {
    const cases: [Record<string, unknown> | 'throw', number, number | string][] = [
      [{ error: 'invalid_grant', error_description: 'not_found' }, 404, 'client_not_found'],
      [
        { error: 'invalid_grant', error_description: 'workspace_mismatch' },
        403,
        'workspace_mismatch',
      ],
      [{ error: 'invalid_grant', error_description: 'tier_required' }, 403, 'tier_required'],
      [
        { error: 'invalid_grant', error_description: 'permission_missing' },
        403,
        'permission_missing',
      ],
      [{ error: 'invalid_request', error_description: 'taxpayer_id' }, 501, 'not_implemented'],
      [{ error: 'temporarily_unavailable' }, 503, 'audit_unavailable'],
      [{ error: 'invalid_grant', error_description: 'something_else' }, 502, 'upstream_error'],
      ['throw', 502, 'upstream_error'],
    ];
    for (const [body, status, code] of cases) {
      identity.by.custodian = body === 'throw' ? 'throw' : { status: 400, body };
      const res = await switchTo();
      expect(res.statusCode, String(code)).toBe(status);
      expect(res.json().code).toBe(code);
    }
    expect(await store.getActing('sess-1')).toBeUndefined();
  });
});

describe('switch guards and switching back', () => {
  it('needs a browser session, CSRF and an empty body', async () => {
    const bearer = await app.inject({
      method: 'POST',
      url: clientUrl('switch'),
      headers: { authorization: 'Bearer access-mobile' },
    });
    expect(bearer.statusCode).toBe(409);
    expect(bearer.json().code).toBe('session_required');

    const noCsrf = await app.inject({
      method: 'POST',
      url: clientUrl('switch'),
      headers: { cookie: headers.cookie },
    });
    expect(noCsrf.statusCode).toBe(403);

    const body = await app.inject({
      method: 'POST',
      url: clientUrl('switch'),
      headers,
      payload: { workspaceId: FIRM },
    });
    expect(body.statusCode).toBe(400);

    const badId = await app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${OWN}/clients/nope/switch`,
      headers,
    });
    expect(badId.json().code).toBe('client_not_found');
    expect(identity.custodianExchanges).toBe(0);
  });

  it('switch-back also ends acting under a grant and answers 204 when not acting', async () => {
    expect((await switchBack()).statusCode).toBe(204);
    await app.inject({ method: 'POST', url: `/api/v1/clients/${GRANT}/session`, headers });
    expect(await store.getActing('sess-1')).toMatchObject({ grantId: GRANT });
    expect((await switchBack()).statusCode).toBe(204);
    expect(await store.getActing('sess-1')).toBeUndefined();
    const noCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/workspaces/switch-back',
      headers: { cookie: headers.cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
  });

  it('a custody switch replaces a grant acting context', async () => {
    await app.inject({ method: 'POST', url: `/api/v1/clients/${GRANT}/session`, headers });
    await switchTo();
    expect(await store.getActing('sess-1')).toMatchObject({
      grantId: '',
      custody: { workspaceId: OWN },
    });
  });
});
