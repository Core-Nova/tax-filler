import type { FastifyInstance } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { MemoryHandoffStore } from '../src/handoffStore.js';
import { MemoryRateLimiter } from '../src/rateLimit.js';
import { type CaseLookup, HandoffService } from '../src/services/handoff.js';
import { MemorySessionStore, type Session } from '../src/session.js';
import type { UpstreamResponse } from '../src/upstream.js';
import { CASE, CSRF, OTHER_CASE, oidc, unusedDocs, unusedFiling } from './finishHarness.js';

const START = Date.parse('2026-12-01T10:00:00Z');
const config = loadConfig({ LOG_LEVEL: 'silent' });
const sessionOf = (id: string, userId: string): Session => ({
  id,
  userId,
  roles: ['TAX_USER'],
  accessToken: `access-${userId}`,
  refreshToken: 'r',
  accessExpiresAt: START + 3_600_000,
  csrfToken: CSRF,
  createdAt: START,
  lastSeenAt: START,
});
const as = (id: string) => ({ cookie: `${sessionCookieName(config)}=${id}`, 'x-csrf-token': CSRF });

class FakeCases implements CaseLookup {
  tokens: string[] = [];
  getCase(token: string, caseId: string): Promise<UpstreamResponse> {
    this.tokens.push(token);
    return Promise.resolve(
      caseId === CASE
        ? { status: 200, body: { id: CASE } }
        : { status: 404, body: { code: 'case_not_found' } },
    );
  }
}

let app: FastifyInstance;
let now: number;
let flagOn: boolean;
let cases: FakeCases;
let limit: number;

async function start() {
  const store = new MemorySessionStore(() => now);
  await store.set(sessionOf('desk', 'user-1'), 1800);
  await store.set(sessionOf('phone', 'user-1'), 1800);
  await store.set(sessionOf('other', 'user-2'), 1800);
  cases = new FakeCases();
  app = await buildApp({
    config,
    store,
    oidc,
    filing: unusedFiling,
    documents: unusedDocs,
    handoff: {
      handoff: new HandoffService(new MemoryHandoffStore(() => now), cases, {
        ttlSeconds: 300,
        now: () => now,
        linkBase: 'https://app.example.test/documents/handoff',
        enabled: async () => flagOn,
      }),
      limiter: new MemoryRateLimiter(() => now),
      limit,
      windowSeconds: 60,
    },
    now: () => now,
  });
}

beforeEach(async () => {
  now = START;
  flagOn = true;
  limit = 10;
  await start();
});

const create = (session = 'desk', id = CASE) =>
  app.inject({ method: 'POST', url: `/api/v1/cases/${id}/handoff`, headers: as(session) });
const redeem = (code: unknown, session = 'phone') =>
  app.inject({
    method: 'POST',
    url: '/api/v1/handoff/redeem',
    headers: as(session),
    payload: { code } as object,
  });

describe('document hand-off from the desktop to the phone', () => {
  it('creates a code for a case of the caller and the phone trades it for that case', async () => {
    const made = await create();
    expect(made.statusCode).toBe(201);
    const { code, expiresAt, link } = made.json();
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(link).toBe(`https://app.example.test/documents/handoff?code=${code}`);
    expect(expiresAt).toBe(new Date(START + 300_000).toISOString());
    expect(cases.tokens).toEqual(['access-user-1']);
    const got = await redeem(code);
    expect(got.statusCode).toBe(200);
    expect(got.json()).toEqual({ caseId: CASE });
  });

  it('carries no personal data: the code is random and differs every time', async () => {
    const a = (await create()).json().code as string;
    const b = (await create()).json().code as string;
    expect(a).not.toBe(b);
    for (const text of [CASE, 'user-1', 'access-user-1']) expect(a).not.toContain(text);
  });

  it('works once: the second trade is 404 handoff_not_found', async () => {
    const { code } = (await create()).json();
    expect((await redeem(code)).statusCode).toBe(200);
    const again = await redeem(code);
    expect(again.statusCode).toBe(404);
    expect(again.json().code).toBe('handoff_not_found');
  });

  it('runs out after the time to live', async () => {
    const { code } = (await create()).json();
    now += 301_000;
    const res = await redeem(code);
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('handoff_not_found');
  });

  it('is bound to the person: another account gets 404 and the code is used up', async () => {
    const { code } = (await create()).json();
    expect((await redeem(code, 'other')).statusCode).toBe(404);
    expect((await redeem(code)).statusCode).toBe(404);
  });

  it("refuses a case that is not the caller's and an unknown code", async () => {
    const res = await create('desk', OTHER_CASE);
    expect(res.statusCode).toBe(404);
    expect((await create('desk', 'not-a-uuid')).statusCode).toBe(404);
    expect((await redeem('unknown-code-unknown-code')).json().code).toBe('handoff_not_found');
  });

  it('does not exist with the flag off', async () => {
    flagOn = false;
    expect((await create()).statusCode).toBe(404);
    expect((await redeem('some-code-some-code')).statusCode).toBe(404);
  });

  it('needs a sign-in and a well-formed body', async () => {
    const anon = await app.inject({
      method: 'POST',
      url: '/api/v1/handoff/redeem',
      payload: { code: 'x' },
    });
    expect(anon.statusCode).toBe(401);
    expect((await redeem(undefined)).statusCode).toBe(400);
    expect((await redeem('x'.repeat(201))).statusCode).toBe(400);
  });

  it('limits how often codes are created or tried', async () => {
    limit = 2;
    await start();
    expect((await redeem('aaaaaaaaaaaaaaaa')).statusCode).toBe(404);
    expect((await redeem('bbbbbbbbbbbbbbbb')).statusCode).toBe(404);
    expect((await redeem('cccccccccccccccc')).statusCode).toBe(429);
  });
});
