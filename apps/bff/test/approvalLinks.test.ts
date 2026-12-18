import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type {
  ApprovalBinding,
  FilingApprovalLinkClient,
  IdentityApprovalLinksClient,
} from '../src/clients/approvalLinks.js';
import type { FinishFilingClient } from '../src/clients/finishFiling.js';
import type { SubmissionClient } from '../src/clients/submission.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { APPROVAL_COOKIE } from '../src/routes/approvalLinks.js';
import { type ActingLookup, ApprovalLinkService } from '../src/services/approvalLinks.js';
import { MemorySessionStore, type Session } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CASE, CSRF, OTHER_CASE, PREP, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const START = Date.parse('2026-12-01T10:00:00Z');
const WS = '0c0c0c0c-1111-4222-8333-444444444444';
const CLIENT = '0d0d0d0d-1111-4222-8333-444444444444';
const LINK = 'A'.repeat(64);
const JWT = 'header.payload.signature';
const config = loadConfig({ LOG_LEVEL: 'silent' });
const sessionOf = (id: string): Session => ({
  id,
  userId: 'accountant-1',
  roles: ['TAX_USER'],
  accessToken: `own-${id}`,
  refreshToken: 'r',
  accessExpiresAt: START + 3_600_000,
  csrfToken: CSRF,
  createdAt: START,
  lastSeenAt: START,
});
const as = (id: string) => ({ cookie: `${sessionCookieName(config)}=${id}`, 'x-csrf-token': CSRF });

/** identity: records the calls; `verify` answers by the code (`123456` right, `000000` wrong). */
class FakeIdentity implements IdentityApprovalLinksClient {
  issued: { token: string; workspaceId: string; taxpayerId: string; binding: ApprovalBinding }[] =
    [];
  steps: string[] = [];
  issue(token: string, workspaceId: string, taxpayerId: string, binding: ApprovalBinding) {
    this.issued.push({ token, workspaceId, taxpayerId, binding });
    return Promise.resolve({ status: 201, body: { id: 'link-1', status: 'open' } });
  }
  list(): Promise<UpstreamResponse> {
    return Promise.resolve({
      status: 200,
      body: {
        items: [
          { id: 'l1', caseId: CASE, status: 'used' },
          { id: 'l2', caseId: OTHER_CASE },
        ],
      },
    });
  }
  step(step: 'open' | 'code' | 'verify', body: { token: string; code?: string }) {
    this.steps.push(step);
    if (body.token !== LINK)
      return Promise.resolve({ status: 404, body: { code: 'approval_link_not_found' } });
    if (step === 'code') {
      return Promise.resolve({
        status: 429,
        body: { code: 'code_rate_limited', retryAfterSeconds: 42, email: 'leak@example.test' },
      });
    }
    if (step === 'verify' && body.code !== '123456') {
      return Promise.resolve({ status: 400, body: { code: 'code_invalid', attemptsLeft: 3 } });
    }
    if (step === 'verify') {
      return Promise.resolve({
        status: 200,
        body: { approvalToken: JWT, expiresAt: new Date(Date.now() + 900_000).toISOString() },
      });
    }
    return Promise.resolve({
      status: 200,
      body: { expiresAt: '2026-12-08T10:00:00Z', codeSent: false },
    });
  }
}

class FakeLinkFiling implements FilingApprovalLinkClient {
  tokens: string[] = [];
  decided = 0;
  linkedCase(approvalToken: string) {
    this.tokens.push(approvalToken);
    return Promise.resolve({ status: 200, body: { caseId: CASE, version: 7 } });
  }
  decide(approvalToken: string) {
    this.tokens.push(approvalToken);
    this.decided += 1;
    return Promise.resolve(
      this.decided === 1
        ? {
            status: 200,
            body: { caseId: CASE, decision: 'approve', status: 'approved', version: 7 },
          }
        : { status: 410, body: { code: 'approval_link_used' } },
    );
  }
}

let caseStatus: string;
const cases = {
  getCase: (_token: string, caseId: string) =>
    Promise.resolve(
      caseId === CASE
        ? { status: 200, body: { id: CASE, status: caseStatus, version: 7 } }
        : { status: 404, body: { code: 'case_not_found' } },
    ),
} as unknown as FinishFilingClient;
const submission = {
  list: () =>
    Promise.resolve({
      status: 200,
      body: {
        preparations: [
          { id: PREP, caseId: CASE, caseVersion: 7, createdAt: '2026-12-01T09:00:00Z' },
          { id: OTHER_CASE, caseId: CASE, caseVersion: 6, createdAt: '2026-11-30T09:00:00Z' },
        ],
      },
    }),
} as unknown as SubmissionClient;

let app: FastifyInstance;
let identity: FakeIdentity;
let filing: FakeLinkFiling;
let flagOn: boolean;
let custody: boolean;
let logs: string;

async function start(limit = 20) {
  const store = new MemorySessionStore(() => START);
  await store.set(sessionOf('desk'), 1800);
  identity = new FakeIdentity();
  filing = new FakeLinkFiling();
  logs = '';
  const acting: ActingLookup = {
    current: () =>
      Promise.resolve(
        custody ? { kind: 'custody' as const, workspaceId: WS, clientUserId: CLIENT } : undefined,
      ),
  };
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    approvalLinks: {
      links: new ApprovalLinkService({
        identity,
        filing,
        cases,
        submission,
        acting,
        enabled: async () => flagOn,
      }),
      limiter: new MemoryRateLimiter(() => START),
      limit,
      windowSeconds: 600,
      cookieSecure: true,
    },
    logStream: { write: (line: string) => (logs += line) } as unknown as NodeJS.WritableStream,
    now: () => START,
  });
}

beforeEach(async () => {
  flagOn = true;
  custody = true;
  caseStatus = 'awaiting_client_approval';
  await start();
});

const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload: payload as object, headers });

describe('sending the link (accountant, custody)', () => {
  it('binds the link to the case version and its preparation and asks identity with the own token', async () => {
    const res = await post(`/api/v1/cases/${CASE}/approval-link`, {}, as('desk'));
    expect(res.statusCode).toBe(201);
    expect(identity.issued).toEqual([
      {
        token: 'own-desk',
        workspaceId: WS,
        taxpayerId: CLIENT,
        binding: { caseId: CASE, caseVersion: 7, preparationId: PREP },
      },
    ]);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('refuses with the flag off, outside custody, or when the case does not wait for the client', async () => {
    flagOn = false;
    expect((await post(`/api/v1/cases/${CASE}/approval-link`, {}, as('desk'))).statusCode).toBe(
      404,
    );
    flagOn = true;
    custody = false;
    const outside = await post(`/api/v1/cases/${CASE}/approval-link`, {}, as('desk'));
    expect(outside.json().code).toBe('custody_required');
    custody = true;
    caseStatus = 'prepared';
    const early = await post(`/api/v1/cases/${CASE}/approval-link`, {}, as('desk'));
    expect(early.statusCode).toBe(409);
    expect(early.json().code).toBe('case_not_awaiting_approval');
    expect(identity.issued).toHaveLength(0);
    expect((await post(`/api/v1/cases/${CASE}/approval-link`, {})).statusCode).toBe(401);
  });

  it('shows only the links of this case', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/cases/${CASE}/approval-links`,
      headers: as('desk'),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().items.map((i: { id: string }) => i.id)).toEqual(['l1']);
  });
});

describe('the client page', () => {
  it('opens, sends the code with retry-after, and passes only the known numbers', async () => {
    const open = await post('/api/v1/approval-links/open', { token: LINK });
    expect(open.statusCode).toBe(200);
    expect(open.headers['referrer-policy']).toBe('no-referrer');
    const code = await post('/api/v1/approval-links/code', { token: LINK });
    expect(code.statusCode).toBe(429);
    expect(code.headers['retry-after']).toBe('42');
    expect(code.json().retryAfterSeconds).toBe(42);
    expect(JSON.stringify(code.json())).not.toContain('leak@');
  });

  it('a wrong code says how many tries are left; the right one sets the strict HttpOnly cookie only', async () => {
    const wrong = await post('/api/v1/approval-links/verify', { token: LINK, code: '000000' });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json()).toMatchObject({ code: 'code_invalid', attemptsLeft: 3 });
    const right = await post('/api/v1/approval-links/verify', { token: LINK, code: '123456' });
    expect(right.statusCode).toBe(200);
    expect(right.body).not.toContain(JWT);
    const cookie = String(right.headers['set-cookie']);
    expect(cookie).toContain(`${APPROVAL_COOKIE}=${JWT}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/api/v1/approval-links');
  });

  it('refuses malformed tokens and codes before calling identity', async () => {
    expect((await post('/api/v1/approval-links/open', { token: 'short' })).statusCode).toBe(400);
    expect(
      (await post('/api/v1/approval-links/verify', { token: LINK, code: '12ab56' })).statusCode,
    ).toBe(400);
    expect(identity.steps).toEqual([]);
  });

  it('reads the case and decides once with the cookie, then clears it; a replay is 410', async () => {
    const cookie = { cookie: `${APPROVAL_COOKIE}=${JWT}` };
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/approval-links/case' })).json().code,
    ).toBe('approval_code_required');
    const linked = await app.inject({
      method: 'GET',
      url: '/api/v1/approval-links/case',
      headers: cookie,
    });
    expect(linked.statusCode).toBe(200);
    const first = await post('/api/v1/approval-links/decision', { decision: 'approve' }, cookie);
    expect(first.statusCode).toBe(200);
    expect(String(first.headers['set-cookie'])).toContain(`${APPROVAL_COOKIE}=;`);
    const replay = await post('/api/v1/approval-links/decision', { decision: 'approve' }, cookie);
    expect(replay.statusCode).toBe(410);
    expect(filing.tokens).toEqual([JWT, JWT, JWT]);
  });

  it('a decline needs a reason', async () => {
    const cookie = { cookie: `${APPROVAL_COOKIE}=${JWT}` };
    expect(
      (await post('/api/v1/approval-links/decision', { decision: 'decline' }, cookie)).statusCode,
    ).toBe(400);
    expect(filing.decided).toBe(0);
  });

  it('is rate limited per address', async () => {
    await start(2);
    await post('/api/v1/approval-links/open', { token: LINK });
    await post('/api/v1/approval-links/open', { token: LINK });
    const third = await post('/api/v1/approval-links/open', { token: LINK });
    expect(third.statusCode).toBe(429);
    expect(third.json().code).toBe('rate_limited');
    expect(identity.steps).toHaveLength(2);
  });

  it('never logs the link token, the code or the approval token', async () => {
    await post('/api/v1/approval-links/verify', { token: LINK, code: '123456' });
    await post(
      '/api/v1/approval-links/decision',
      { decision: 'approve' },
      { cookie: `${APPROVAL_COOKIE}=${JWT}` },
    );
    expect(logs).not.toContain(LINK);
    expect(logs).not.toContain('123456');
    expect(logs).not.toContain(JWT);
  });
});
