import type { Redis } from 'ioredis';
import { type OidcClient, isTransientOidcError } from './oidc.js';
import { type Session, type SessionStore, randomId } from './session.js';

/** An access token this close to its end (or past it) is renewed. */
export const REFRESH_MARGIN_MS = 60_000;

/**
 * Renews the tokens of the session it is given, in place. Returns false when the session must end
 * (refresh refused, role revoked). Never logs a token.
 */
export type RenewSession = (session: Session) => Promise<boolean>;

/**
 * The session could not be renewed right now and is NOT dead: another replica holds the refresh and
 * did not finish in time, or identity-service did not answer (network error, timeout, 5xx). The
 * caller answers 503 session_refresh_busy and keeps the session.
 */
export class SessionRefreshBusyError extends Error {
  constructor(reason = 'session refresh is in progress elsewhere') {
    super(reason);
    this.name = 'SessionRefreshBusyError';
  }
}

/**
 * For a renewal's catch block: a transient failure of the token call (no answer, timeout, 5xx)
 * must not end the session, so it is rethrown as busy; anything else (an OAuth error answer such
 * as invalid_grant) is final and returns false.
 */
export function refreshFailure(error: unknown): false {
  if (isTransientOidcError(error))
    throw new SessionRefreshBusyError('identity-service unavailable');
  return false;
}

/**
 * Keeps the access token of a session fresh without ever presenting one refresh token twice
 * (identity-service revokes the session on reuse of a rotated refresh token).
 */
export interface SessionRefresher {
  /**
   * The session with a fresh access token, or undefined when it is dead (the store entry is then
   * already deleted by whoever decided so). Callers must continue with the returned object, not with
   * the one they passed in: its tokens may be stale. Throws SessionRefreshBusyError when another
   * replica holds the refresh and did not finish within the wait cap.
   */
  ensureFresh(session: Session, renew: RenewSession): Promise<Session | undefined>;
}

/** A short exclusive lock shared by all replicas (SET NX PX in Redis). */
export interface RefreshLock {
  /** An owner token when the lock was taken, undefined when someone else holds it. */
  acquire(key: string, ttlMs: number): Promise<string | undefined>;
  /** Releases only if `token` still owns the lock (compare and delete). */
  release(key: string, token: string): Promise<void>;
}

/** Same semantics as the Redis lock, in one process: for tests and for simulating replicas. */
export class MemoryRefreshLock implements RefreshLock {
  private held = new Map<string, { token: string; expires: number }>();
  constructor(private now: () => number = Date.now) {}

  async acquire(key: string, ttlMs: number) {
    const current = this.held.get(key);
    if (current && current.expires > this.now()) return undefined;
    const token = randomId(16);
    this.held.set(key, { token, expires: this.now() + ttlMs });
    return token;
  }
  async release(key: string, token: string) {
    if (this.held.get(key)?.token === token) this.held.delete(key);
  }
}

const COMPARE_AND_DELETE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

export class RedisRefreshLock implements RefreshLock {
  constructor(
    private redis: Redis,
    private prefix = 'bff:refresh:',
  ) {}

  async acquire(key: string, ttlMs: number) {
    const token = randomId(16);
    const ok = await this.redis.set(`${this.prefix}${key}`, token, 'PX', ttlMs, 'NX');
    return ok === 'OK' ? token : undefined;
  }
  async release(key: string, token: string) {
    await this.redis.eval(COMPARE_AND_DELETE, 1, `${this.prefix}${key}`, token);
  }
}

export interface RefresherOptions {
  /** Idle lifetime used when the renewed session is saved. */
  idleSeconds: number;
  /** Separates the keys of different session kinds (user, admin). */
  namespace?: string;
  /** Across replicas; absent means this process only. */
  lock?: RefreshLock | undefined;
  now?: () => number;
  lockTtlMs?: number;
  /** Limit for one renewal; keep it well below lockTtlMs so a hung identity cannot hold the lock. */
  renewTimeoutMs?: number;
  /** Total time a caller waits for another replica's refresh. */
  waitMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class SingleFlightSessionRefresher implements SessionRefresher {
  private inflight = new Map<string, Promise<Session | undefined>>();
  private now: () => number;
  private lockTtlMs: number;
  private renewTimeoutMs: number;
  private waitMs: number;
  private pollMs: number;
  private sleep: (ms: number) => Promise<void>;

  constructor(
    private store: SessionStore,
    private options: RefresherOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.lockTtlMs = options.lockTtlMs ?? 10_000;
    this.renewTimeoutMs = options.renewTimeoutMs ?? 5_000;
    this.waitMs = options.waitMs ?? 5_000;
    this.pollMs = options.pollMs ?? 100;
    this.sleep = options.sleep ?? pause;
  }

  async ensureFresh(session: Session, renew: RenewSession): Promise<Session | undefined> {
    if (this.isFresh(session)) return session;
    let flight = this.inflight.get(session.id);
    if (!flight) {
      flight = this.coordinate(session.id, renew).finally(() => this.inflight.delete(session.id));
      this.inflight.set(session.id, flight);
    }
    const result = await flight;
    // every caller gets its own copy: they touch and save it independently
    return result ? structuredClone(result) : undefined;
  }

  private isFresh(session: Session): boolean {
    return session.accessExpiresAt - this.now() > REFRESH_MARGIN_MS;
  }

  private lockKey(id: string): string {
    return `${this.options.namespace ?? 'user'}:${id}`;
  }

  private async take(key: string): Promise<string | undefined> {
    const lock = this.options.lock;
    return lock ? lock.acquire(key, this.lockTtlMs) : 'local';
  }

  private async coordinate(id: string, renew: RenewSession): Promise<Session | undefined> {
    const key = this.lockKey(id);
    const token = await this.take(key);
    if (token) return this.holdAndRefresh(id, key, token, renew);
    return this.waitForHolder(id, key, renew);
  }

  /** Polls the store until the holder's result shows up; after the cap, tries the lock once. */
  private async waitForHolder(id: string, key: string, renew: RenewSession) {
    const attempts = Math.max(1, Math.ceil(this.waitMs / this.pollMs));
    for (let i = 0; i < attempts; i += 1) {
      await this.sleep(this.pollMs);
      const stored = await this.store.get(id);
      if (!stored) return undefined; // the holder decided the session is dead
      if (this.isFresh(stored)) return stored;
    }
    const token = await this.take(key);
    if (!token) throw new SessionRefreshBusyError();
    return this.holdAndRefresh(id, key, token, renew);
  }

  /** Runs with the lock: re-reads first (someone may have refreshed already), then renews and saves. */
  private async holdAndRefresh(id: string, key: string, token: string, renew: RenewSession) {
    try {
      const stored = await this.store.get(id);
      if (!stored) return undefined;
      if (this.isFresh(stored)) return stored;
      if (!stored.refreshToken || !(await this.renewSafely(stored, renew))) {
        await this.store.delete(id);
        return undefined;
      }
      await this.store.set(stored, this.options.idleSeconds);
      return stored;
    } finally {
      await this.options.lock?.release(key, token);
    }
  }

  private async renewSafely(session: Session, renew: RenewSession): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new SessionRefreshBusyError('refresh timed out')),
        this.renewTimeoutMs,
      );
    });
    try {
      return await Promise.race([renew(session), limit]);
    } catch (e) {
      if (e instanceof SessionRefreshBusyError) throw e; // not the session's fault: keep it
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The renewal for a user session: new tokens from the identity provider, nothing else changes. */
export function oidcRenewer(oidc: OidcClient, now: () => number): RenewSession {
  return async (session) => {
    if (!session.refreshToken) return false;
    try {
      const tokens = await oidc.refresh(session.refreshToken);
      session.accessToken = tokens.accessToken;
      session.refreshToken = tokens.refreshToken ?? session.refreshToken;
      session.accessExpiresAt = now() + tokens.expiresInSeconds * 1000;
      return true;
    } catch (e) {
      return refreshFailure(e);
    }
  };
}

/**
 * Renews the tokens of a stored session now, even when the access token is still valid (after a change the new
 * token must show, such as joining a firm). Goes through the same single flight and lock as every other refresh,
 * so a refresh token is never presented twice. Returns the renewed session, or undefined when it is gone or ended.
 */
export async function refreshNow(
  refresher: SessionRefresher,
  store: SessionStore,
  sessionId: string,
  renew: RenewSession,
  idleSeconds: number,
): Promise<Session | undefined> {
  const stored = await store.get(sessionId);
  if (!stored) return undefined;
  stored.accessExpiresAt = 0;
  await store.set(stored, idleSeconds);
  return refresher.ensureFresh(stored, renew);
}

/** {@link refreshNow} for the routes that renew a session by its id; false when it is gone or ended. */
export function sessionRenewer(
  refresher: SessionRefresher,
  store: SessionStore,
  renew: RenewSession,
  idleSeconds: number,
): (sessionId: string) => Promise<boolean> {
  return async (sessionId) =>
    (await refreshNow(refresher, store, sessionId, renew, idleSeconds)) !== undefined;
}
