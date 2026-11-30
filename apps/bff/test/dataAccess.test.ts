import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ExportClient, IdentityAccountClient } from '../src/clients/account.js';
import type { DataAccessClient, DataAccessQuery } from '../src/clients/dataAccess.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { AccountService } from '../src/services/account.js';
import { AccountExportService } from '../src/services/accountExport.js';
import { DataAccessService } from '../src/services/dataAccess.js';
import { MemorySessionStore } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CSRF, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const CLOCK = Date.parse('2026-11-29T10:00:00Z');
const ACCOUNTANT = '0b7c4a52-2f1e-4d8a-9b3c-5e6f7a8b9c0d';
const ENTRY = {
  decisionId: '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b',
  time: '2026-11-29T09:30:00.000Z',
  actor: { relationship: 'delegate', bundle: 'delegate', id: ACCOUNTANT },
  service: 'filing-service',
  permission: 'case.read',
  resourceType: 'case',
  result: 'allow',
};

class FakeAudit implements DataAccessClient {
  calls: { token: string; query: DataAccessQuery }[] = [];
  answer: UpstreamResponse | 'throw' = {
    status: 200,
    body: { items: [ENTRY], nextCursor: 'next-1' },
  };
  list(token: string, query: DataAccessQuery) {
    this.calls.push({ token, query });
    if (this.answer === 'throw') return Promise.reject(new Error('connection refused'));
    return Promise.resolve(this.answer);
  }
}

const unusedIdentity = {} as IdentityAccountClient;
const unusedExport = {} as ExportClient;

let app: FastifyInstance;
let audit: FakeAudit;
const config = loadConfig({ LOG_LEVEL: 'silent' });
const headers = { cookie: `${sessionCookieName(config)}=sess-1` };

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
  audit = new FakeAudit();
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    account: {
      account: new AccountService(unusedIdentity),
      export: new AccountExportService(
        unusedExport,
        new MemoryRateLimiter(() => CLOCK),
        { limit: 3, windowSeconds: 3600 },
        () => CLOCK,
      ),
      dataAccess: new DataAccessService(audit),
    },
    now: () => CLOCK,
  });
});

const get = (url: string, withSession = true) =>
  app.inject({ method: 'GET', url, headers: withSession ? headers : {} });

describe('GET /api/v1/account/data-access', () => {
  it('needs a session', async () => {
    const res = await get('/api/v1/account/data-access', false);
    expect(res.statusCode).toBe(401);
    expect(audit.calls).toEqual([]);
  });

  it('relays audit-service with the user own token and passes the paging on', async () => {
    const res = await get('/api/v1/account/data-access?limit=10&cursor=abc');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({ items: [ENTRY], nextCursor: 'next-1' });
    expect(audit.calls).toEqual([{ token: 'access-session', query: { limit: 10, cursor: 'abc' } }]);
  });

  it('keeps only the contract fields and drops items that do not fit', async () => {
    audit.answer = {
      status: 200,
      body: {
        items: [
          { ...ENTRY, extra: 'marker', actor: { ...ENTRY.actor, name: 'marker' } },
          { decisionId: 'x' },
        ],
        nextCursor: null,
        debug: 'marker',
      },
    };
    const res = await get('/api/v1/account/data-access');
    expect(res.json()).toEqual({ items: [ENTRY], nextCursor: null });
    expect(res.body).not.toContain('marker');
    expect(audit.calls[0]?.query).toEqual({});
  });

  it('rejects bad paging before calling audit-service', async () => {
    for (const q of ['limit=0', 'limit=101', 'limit=x', 'other=1']) {
      const res = await get(`/api/v1/account/data-access?${q}`);
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('validation_failed');
    }
    expect(audit.calls).toEqual([]);
  });

  it('keeps a refusal code of audit-service and turns an outage into 502', async () => {
    audit.answer = { status: 403, body: { code: 'owner_in_person_required' } };
    const refused = await get('/api/v1/account/data-access');
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('owner_in_person_required');
    audit.answer = 'throw';
    const down = await get('/api/v1/account/data-access');
    expect(down.statusCode).toBe(502);
    expect(down.json().code).toBe('upstream_error');
  });
});
