import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig, sessionCookieName } from '../src/config.js';
import { type Identity, type OidcClient, OidcError, type TokenSet } from '../src/oidc.js';
import { AdminSessionService } from '../src/services/adminSession.js';
import {
  MemorySessionStore,
  RedisSessionStore,
  type Session,
  type SessionStore,
} from '../src/session.js';
import {
  MemoryRefreshLock,
  RedisRefreshLock,
  type RefreshLock,
  SessionRefreshBusyError,
  SingleFlightSessionRefresher,
} from '../src/sessionRefresh.js';
import type { DocumentClient, FilingClient } from '../src/upstream.js';

const START = 1_800_000_000_000;
const config = loadConfig({ LOG_LEVEL: 'silent' });
const IDLE = config.SESSION_IDLE_MINUTES * 60;

/**
 * Stands in for identity-service WITH reuse detection: presenting a refresh token that is not the
 * current one is an error, so a second call with the same token fails like the real thing.
 */
class RotatingOidc implements OidcClient {
  calls = 0;
  reuseErrors = 0;
  /** Makes the next refreshes fail: an OAuth error answer, or a transient fault. */
  failRefresh = false;
  transientFault: 'network' | 'http503' | 'hang' | undefined;
  private current = 'refresh-0';
  constructor(private delayMs = 25) {}

  authorizeUrl() {
    return 'http://identity.test/authorize';
  }
  async exchangeCode(): Promise<TokenSet> {
    return { accessToken: 'access-x', refreshToken: this.current, expiresInSeconds: 600 };
  }
  async refresh(refreshToken: string): Promise<TokenSet> {
    this.calls += 1;
    // test-quality: allow-sleep a slow token endpoint, so that concurrent refreshes overlap
    await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.transientFault === 'hang') await new Promise(() => undefined);
    if (this.transientFault === 'network') throw new TypeError('fetch failed');
    if (this.transientFault === 'http503') throw new OidcError('token endpoint answered 503', 503);
    if (this.failRefresh) throw new OidcError('invalid_grant', 400);
    if (refreshToken !== this.current) {
      this.reuseErrors += 1;
      throw new Error('invalid_grant: refresh token reused');
    }
    this.current = `refresh-${this.calls}`;
    return {
      accessToken: `access-new-${this.calls}`,
      refreshToken: this.current,
      expiresInSeconds: 600,
    };
  }
  async verifyAccessToken(): Promise<Identity> {
    return { userId: 'user-1', roles: ['ADMIN'] };
  }
  async register() {
    return { status: 500, body: undefined };
  }
  async verifyEmail() {
    return { status: 500, body: undefined };
  }
  async requestPasswordReset() {
    return { status: 500, body: undefined };
  }
  async confirmPasswordReset() {
    return { status: 500, body: undefined };
  }
}

/** Upstream clients answer 200 to anything and record the token they were given. */
class RecordingFiling {
  tokens: string[] = [];
  listCases(token: string) {
    this.tokens.push(token);
    return Promise.resolve({ status: 200, body: { cases: [] } });
  }
}

const noDocuments = {} as DocumentClient;

function nearExpiry(id: string): Session {
  return {
    id,
    userId: 'user-1',
    roles: ['ADMIN'],
    accessToken: 'access-old',
    refreshToken: 'refresh-0',
    accessExpiresAt: START + 30_000, // inside the 60 s renewal margin
    csrfToken: 'csrf',
    createdAt: START,
    lastSeenAt: START,
  };
}

function replica(
  store: SessionStore,
  oidc: OidcClient,
  filing: RecordingFiling,
  lock?: RefreshLock,
) {
  return buildApp({
    config,
    store,
    oidc,
    filing: filing as unknown as FilingClient,
    documents: noDocuments,
    now: () => START,
    refresher: new SingleFlightSessionRefresher(store, {
      idleSeconds: IDLE,
      now: () => START,
      lock,
      pollMs: 5,
      waitMs: 2000,
      renewTimeoutMs: 200,
    }),
  });
}

function getCases(app: FastifyInstance, id: string) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/cases',
    headers: { cookie: `${sessionCookieName(config)}=${id}` },
  });
}

describe('single-flight refresh, user session', () => {
  it('5 concurrent requests cause exactly one refresh and all use the new token', async () => {
    const store = new MemorySessionStore(() => START);
    const oidc = new RotatingOidc();
    const filing = new RecordingFiling();
    const app = await replica(store, oidc, filing);
    await store.set(nearExpiry('s1'), IDLE);

    const results = await Promise.all([1, 2, 3, 4, 5].map(() => getCases(app, 's1')));

    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200]);
    expect(oidc.calls).toBe(1);
    expect(oidc.reuseErrors).toBe(0);
    expect(filing.tokens).toEqual(Array(5).fill('access-new-1'));
    const saved = await store.get('s1');
    expect(saved?.accessToken).toBe('access-new-1');
    expect(saved?.refreshToken).toBe('refresh-1');
  });

  it('a later request finds the refreshed session and does not refresh again', async () => {
    const store = new MemorySessionStore(() => START);
    const oidc = new RotatingOidc(0);
    const app = await replica(store, oidc, new RecordingFiling());
    await store.set(nearExpiry('s1'), IDLE);
    // a request that read the session before the refresh finished is handled by the re-read
    const [first, second] = await Promise.all([getCases(app, 's1'), getCases(app, 's1')]);
    const third = await getCases(app, 's1');
    expect([first.statusCode, second.statusCode, third.statusCode]).toEqual([200, 200, 200]);
    expect(oidc.calls).toBe(1);
  });

  it('two replicas sharing a store and a lock cause one refresh', async () => {
    const store = new MemorySessionStore(() => START);
    const lock = new MemoryRefreshLock();
    const oidc = new RotatingOidc();
    const filing = new RecordingFiling();
    const a = await replica(store, oidc, filing, lock);
    const b = await replica(store, oidc, filing, lock);
    await store.set(nearExpiry('s1'), IDLE);

    const results = await Promise.all([
      getCases(a, 's1'),
      getCases(b, 's1'),
      getCases(a, 's1'),
      getCases(b, 's1'),
    ]);

    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200]);
    expect(oidc.calls).toBe(1);
    expect(oidc.reuseErrors).toBe(0);
    expect(new Set(filing.tokens)).toEqual(new Set(['access-new-1']));
  });

  it('a failed refresh ends the session once; every waiter sees it as dead', async () => {
    const store = new MemorySessionStore(() => START);
    const lock = new MemoryRefreshLock();
    const oidc = new RotatingOidc();
    oidc.failRefresh = true;
    const a = await replica(store, oidc, new RecordingFiling(), lock);
    const b = await replica(store, oidc, new RecordingFiling(), lock);
    await store.set(nearExpiry('s1'), IDLE);

    const results = await Promise.all([
      getCases(a, 's1'),
      getCases(a, 's1'),
      getCases(b, 's1'),
      getCases(b, 's1'),
    ]);

    expect(results.map((r) => r.statusCode)).toEqual([401, 401, 401, 401]);
    expect(oidc.calls).toBe(1);
    expect(await store.get('s1')).toBeUndefined();
  });

  it('answers 503, and keeps the session, when the holder does not finish within the cap', async () => {
    const store = new MemorySessionStore(() => START);
    const lock = new MemoryRefreshLock();
    await lock.acquire('user:s1', 60_000); // someone else holds it and never finishes
    const refresher = new SingleFlightSessionRefresher(store, {
      idleSeconds: IDLE,
      now: () => START,
      lock,
      pollMs: 1,
      waitMs: 5,
    });
    const app = await buildApp({
      config,
      store,
      oidc: new RotatingOidc(),
      filing: new RecordingFiling() as unknown as FilingClient,
      documents: noDocuments,
      now: () => START,
      refresher,
    });
    await store.set(nearExpiry('s1'), IDLE);

    const res = await getCases(app, 's1');

    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe('session_refresh_busy');
    expect(await store.get('s1')).toBeDefined();
    await expect(refresher.ensureFresh(nearExpiry('s1'), async () => true)).rejects.toBeInstanceOf(
      SessionRefreshBusyError,
    );
  });
});

describe('MemoryRefreshLock', () => {
  it('is exclusive, released only by its owner, and expires', async () => {
    let clock = 0;
    const lock = new MemoryRefreshLock(() => clock);
    const mine = await lock.acquire('k', 1000);
    expect(mine).toBeDefined();
    expect(await lock.acquire('k', 1000)).toBeUndefined();
    await lock.release('k', 'someone-else');
    expect(await lock.acquire('k', 1000)).toBeUndefined();
    clock += 1001;
    const next = await lock.acquire('k', 1000);
    expect(next).toBeDefined();
    await lock.release('k', mine!); // the expired owner must not free the new holder's lock
    expect(await lock.acquire('k', 1000)).toBeUndefined();
  });
});

async function adminService(
  store: SessionStore,
  oidc: OidcClient,
  lock?: RefreshLock,
): Promise<AdminSessionService> {
  const options = { idleSeconds: 900, maxMs: 28_800_000, now: () => START };
  return new AdminSessionService(oidc, store, {
    ...options,
    refresher: new SingleFlightSessionRefresher(store, {
      idleSeconds: 900,
      namespace: 'admin',
      now: () => START,
      lock,
      pollMs: 5,
      waitMs: 2000,
      renewTimeoutMs: 200,
    }),
  });
}

describe('single-flight refresh, admin session', () => {
  it('5 concurrent authenticate calls cause one refresh', async () => {
    const store = new MemorySessionStore(() => START);
    const oidc = new RotatingOidc();
    const service = await adminService(store, oidc);
    await store.set(nearExpiry('a1'), 900);

    const sessions = await Promise.all([1, 2, 3, 4, 5].map(() => service.authenticate('a1')));

    expect(oidc.calls).toBe(1);
    expect(sessions.map((s) => s?.accessToken)).toEqual(Array(5).fill('access-new-1'));
  });

  it('two replicas cause one refresh', async () => {
    const store = new MemorySessionStore(() => START);
    const lock = new MemoryRefreshLock();
    const oidc = new RotatingOidc();
    const a = await adminService(store, oidc, lock);
    const b = await adminService(store, oidc, lock);
    await store.set(nearExpiry('a1'), 900);

    const sessions = await Promise.all([a.authenticate('a1'), b.authenticate('a1')]);

    expect(oidc.calls).toBe(1);
    expect(oidc.reuseErrors).toBe(0);
    expect(sessions.map((s) => s?.accessToken)).toEqual(['access-new-1', 'access-new-1']);
  });

  it('a failed refresh deletes the session once and the other caller sees it as dead', async () => {
    const store = new MemorySessionStore(() => START);
    const lock = new MemoryRefreshLock();
    const oidc = new RotatingOidc();
    oidc.failRefresh = true;
    const a = await adminService(store, oidc, lock);
    const b = await adminService(store, oidc, lock);
    await store.set(nearExpiry('a1'), 900);

    const sessions = await Promise.all([a.authenticate('a1'), b.authenticate('a1')]);

    expect(sessions).toEqual([undefined, undefined]);
    expect(oidc.calls).toBe(1);
    expect(await store.get('a1')).toBeUndefined();
  });
});

describe('single-flight refresh with Redis (needs `pnpm infra:up`)', () => {
  const redis = new Redis('redis://:dev-redis@localhost:6379', {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });
  const run = `bfftest:${randomUUID()}:`;
  afterAll(() => redis.disconnect());

  it('the lock is exclusive and only its owner releases it', async () => {
    await redis.connect();
    const lock = new RedisRefreshLock(redis, `${run}lock:`);
    const mine = await lock.acquire('user:x', 5000);
    expect(mine).toBeDefined();
    expect(await lock.acquire('user:x', 5000)).toBeUndefined();
    await lock.release('user:x', 'not-the-owner');
    expect(await lock.acquire('user:x', 5000)).toBeUndefined();
    await lock.release('user:x', mine!);
    const again = await lock.acquire('user:x', 5000);
    expect(again).toBeDefined();
    await lock.release('user:x', again!);
  });

  it('two replicas with the Redis store and lock cause one refresh', async () => {
    const store = new RedisSessionStore(redis, `${run}sess:`);
    const lock = new RedisRefreshLock(redis, `${run}lock2:`);
    const oidc = new RotatingOidc();
    const filing = new RecordingFiling();
    const a = await replica(store, oidc, filing, lock);
    const b = await replica(store, oidc, filing, lock);
    await store.set(nearExpiry('r1'), IDLE);

    const results = await Promise.all([
      getCases(a, 'r1'),
      getCases(b, 'r1'),
      getCases(a, 'r1'),
      getCases(b, 'r1'),
    ]);

    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200]);
    expect(oidc.calls).toBe(1);
    expect(oidc.reuseErrors).toBe(0);
    expect((await store.get('r1'))?.accessToken).toBe('access-new-1');
    await store.delete('r1');
  });
});

describe('refresh failures: transient ones keep the session', () => {
  const faults = ['network', 'http503', 'hang'] as const;

  it.each(faults)('a %s fault answers 503, keeps the session and its tokens', async (fault) => {
    const store = new MemorySessionStore(() => START);
    const oidc = new RotatingOidc();
    oidc.transientFault = fault;
    const app = await replica(store, oidc, new RecordingFiling());
    await store.set(nearExpiry('s1'), IDLE);

    const results = await Promise.all([getCases(app, 's1'), getCases(app, 's1')]);

    expect(results.map((r) => r.statusCode)).toEqual([503, 503]);
    expect(results[0]?.json().code).toBe('session_refresh_busy');
    expect(results[0]?.headers['retry-after']).toBe('1');
    expect(oidc.calls).toBe(1);
    expect((await store.get('s1'))?.refreshToken).toBe('refresh-0');

    oidc.transientFault = undefined; // identity is back: the same session carries on
    expect((await getCases(app, 's1')).statusCode).toBe(200);
  });

  it('an OAuth error answer (invalid_grant, 400) still ends the session', async () => {
    const store = new MemorySessionStore(() => START);
    const oidc = new RotatingOidc();
    oidc.failRefresh = true;
    const app = await replica(store, oidc, new RecordingFiling());
    await store.set(nearExpiry('s1'), IDLE);
    expect((await getCases(app, 's1')).statusCode).toBe(401);
    expect(await store.get('s1')).toBeUndefined();
  });

  it('the hung call frees the lock before it would expire', async () => {
    const store = new MemorySessionStore(() => START);
    const lock = new MemoryRefreshLock();
    const oidc = new RotatingOidc();
    oidc.transientFault = 'hang';
    const app = await replica(store, oidc, new RecordingFiling(), lock);
    await store.set(nearExpiry('s1'), IDLE);
    expect((await getCases(app, 's1')).statusCode).toBe(503);
    expect(await lock.acquire('user:s1', 1000)).toBeDefined(); // released, not held until its TTL
  });

  it('the admin session also survives a transient fault, and ends on invalid_grant', async () => {
    const store = new MemorySessionStore(() => START);
    const oidc = new RotatingOidc();
    const service = await adminService(store, oidc);
    await store.set(nearExpiry('a1'), 900);
    oidc.transientFault = 'http503';
    await expect(service.authenticate('a1')).rejects.toBeInstanceOf(SessionRefreshBusyError);
    expect(await store.get('a1')).toBeDefined();
    oidc.transientFault = undefined;
    oidc.failRefresh = true;
    expect(await service.authenticate('a1')).toBeUndefined();
    expect(await store.get('a1')).toBeUndefined();
  });
});

async function staleCopyCannotBringBackTokens(store: SessionStore, id: string) {
  await store.set({ ...nearExpiry(id), roles: [] }, 30);
  const stale = (await store.get(id))!; // a request reads the session ...
  await store.set(
    {
      ...stale,
      accessToken: 'access-new-1',
      refreshToken: 'refresh-1',
      accessExpiresAt: START + 600_000,
    },
    30,
  ); // ... a refresh saves new tokens ...
  await store.touch(stale.id, START + 5000, 60); // ... the request then records its activity
  const after = (await store.get(id))!;
  expect(after.accessToken).toBe('access-new-1');
  expect(after.refreshToken).toBe('refresh-1');
  expect(after.accessExpiresAt).toBe(START + 600_000);
  expect(after.roles).toEqual([]);
  expect(after.lastSeenAt).toBe(START + 5000);
  await store.touch('missing', 1, 60);
  expect(await store.get('missing')).toBeUndefined();
}

describe('touch never writes tokens', () => {
  it('memory store', async () => {
    await staleCopyCannotBringBackTokens(new MemorySessionStore(() => START), 'm1');
  });

  it('redis store (needs pnpm infra:up), and the expiry restarts', async () => {
    const redis = new Redis('redis://:dev-redis@localhost:6379', {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
    try {
      await redis.connect();
      const prefix = `bfftest:${randomUUID()}:touch:`;
      await staleCopyCannotBringBackTokens(new RedisSessionStore(redis, prefix), 'x1');
      const ttl = await redis.ttl(`${prefix}sess:x1`);
      expect(ttl).toBeGreaterThan(30); // 60 s from touch, not the 30 s of the earlier set
      await redis.del(`${prefix}sess:x1`);
    } finally {
      redis.disconnect();
    }
  });

  it('a request that read the session before a refresh does not undo it (app level)', async () => {
    const inner = new MemorySessionStore(() => START);
    const oidc = new RotatingOidc();
    const app = await replica(inner, oidc, new RecordingFiling());
    const fresh = { ...nearExpiry('s1'), accessExpiresAt: START + 600_000 };
    await inner.set(fresh, IDLE);
    const res = await getCases(app, 's1'); // fresh: no refresh, only a touch
    expect(res.statusCode).toBe(200);
    await inner.set({ ...fresh, accessToken: 'access-new-9', refreshToken: 'refresh-9' }, IDLE);
    await getCases(app, 's1');
    expect((await inner.get('s1'))?.refreshToken).toBe('refresh-9');
  });
});
