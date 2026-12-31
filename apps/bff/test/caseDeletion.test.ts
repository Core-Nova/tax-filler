import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { CaseDeletionClient } from '../src/clients/caseDeletion.js';
import type { IdentityDelegationClient } from '../src/clients/delegation.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { CaseDeletionService } from '../src/services/caseDeletion.js';
import { ActingService, DelegationService } from '../src/services/delegation.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CASE, CSRF, Recorder, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const START = Date.parse('2026-12-01T10:00:00Z');
const GRANT = '6b0c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const CLIENT = '0f8fad5b-d9cb-469f-a165-70867728950e';
const url = `/api/v1/cases/${CASE}`;

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const actingJwt = [
  b64({ alg: 'RS256' }),
  b64({
    sub: CLIENT,
    act: { sub: 'user-1' },
    scope: ['case:read', 'filing:prepare'],
    tax_years: [2026],
    delegation_id: GRANT,
    grant_exp: Date.parse('2027-03-01T00:00:00Z') / 1000,
  }),
  'signature',
].join('.');

const identity = {
  exchange: () =>
    Promise.resolve({
      status: 200,
      body: { access_token: actingJwt, token_type: 'Bearer', expires_in: 300 },
    }),
} as unknown as IdentityDelegationClient;

class FakeDeletion extends Recorder implements CaseDeletionClient {
  remove(token: string, caseId: string, ifMatch?: string): Promise<UpstreamResponse> {
    return this.pick('remove', token, caseId, ifMatch);
  }
}

let filing: FakeDeletion;
let store: MemorySessionStore;
let acting: ActingService;
let app: FastifyInstance;

const config = loadConfig({ LOG_LEVEL: 'silent' });
const headers = {
  cookie: `${sessionCookieName(config)}=sess-1`,
  'x-csrf-token': CSRF,
  'if-match': '"3"',
};

beforeEach(async () => {
  filing = new FakeDeletion();
  filing.by.remove = { status: 204, body: undefined };
  store = new MemorySessionStore(() => START);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAXPAYER'],
      accessToken: 'access-session',
      refreshToken: 'refresh-session',
      accessExpiresAt: START + 3_600_000,
      csrfToken: CSRF,
      createdAt: START,
      lastSeenAt: START,
    },
    1800,
  );
  acting = new ActingService(identity, store, { idleSeconds: 1800, now: () => START });
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    caseDeletion: new CaseDeletionService(filing),
    delegation: { delegations: new DelegationService(identity), acting },
    now: () => START,
  });
});

const remove = (over: Record<string, string> = {}) =>
  app.inject({ method: 'DELETE', url, headers: { ...headers, ...over } });

describe('DELETE /api/v1/cases/{id} (V49)', () => {
  it('passes the own token and If-Match on and answers 204', async () => {
    const res = await remove();
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(filing.calls).toEqual([{ op: 'remove', args: ['access-session', CASE, '"3"'] }]);
  });

  it.each([
    [404, 'case_not_found'],
    [404, 'not_found'],
    [403, 'owner_in_person_required'],
    [409, 'case_not_deletable'],
    [409, 'case_held_by_workspace'],
    [409, 'case_changed'],
    [503, 'audit_unavailable'],
  ])('relays %i %s', async (status, code) => {
    filing.by.remove = { status, body: { code, detail: 'status=filed' } };
    const res = await remove();
    expect(res.statusCode).toBe(status);
    expect(res.json<{ code: string }>().code).toBe(code);
    expect(JSON.stringify(res.json())).not.toContain('status=filed');
  });

  it('turns any other service failure into a generic 502', async () => {
    filing.by.remove = { status: 500, body: { code: 'boom' } };
    const res = await remove();
    expect(res.statusCode).toBe(502);
    expect(res.json<{ code: string }>().code).toBe('upstream_error');
  });

  it('needs a session and the CSRF token, and takes only a case id', async () => {
    expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(401);
    expect((await remove({ 'x-csrf-token': 'wrong' })).statusCode).toBe(403);
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/cases/nope', headers });
    expect(res.statusCode).toBe(404);
    expect(filing.calls).toEqual([]);
  });

  it('refuses a session acting for a client itself, without calling filing-service', async () => {
    const session = await store.get('sess-1');
    if (!session) throw new Error('no session');
    await acting.open(session, GRANT);
    const res = await remove();
    expect(res.statusCode).toBe(403);
    expect(res.json<{ code: string }>().code).toBe('owner_in_person_required');
    expect(filing.calls).toEqual([]);
  });
});
