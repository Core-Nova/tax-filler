import { randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';

export interface Session {
  id: string;
  userId: string;
  roles: string[];
  accessToken: string;
  refreshToken: string | undefined;
  /** epoch milliseconds */
  accessExpiresAt: number;
  csrfToken: string;
  createdAt: number;
  lastSeenAt: number;
  /**
   * identity's session id (`sid` of the access token): which of identity's signed-in sessions this one is, so ending that
   * session from "Your devices" also ends this one. Absent in sessions made before it was kept.
   */
  sid?: string;
}

/**
 * An accountant working in a client's case (PV10): the exchanged access token (sub = client, act = accountant) and
 * what it covers. Kept under its own key next to the session, never inside it: the session JSON is written by the
 * token refresher alone, and the acting token is renewed on its own schedule (5 minutes). Never sent to the browser.
 */
export interface ActingContext {
  /** The grant acted under; empty for a custodian context (AC10), which has none. */
  grantId: string;
  /** Set when acting as the custodian of a managed taxpayer of this workspace (AC05 exchange, no grant). */
  custody?: { workspaceId: string };
  clientUserId: string;
  accessToken: string;
  /** epoch milliseconds: when the acting token ends */
  expiresAt: number;
  /** epoch milliseconds: when the grant ends, or null when the token does not say */
  grantExpiresAt: number | null;
  scopes: string[];
  taxYears: number[];
}

export interface LoginAttempt {
  verifier: string;
  createdAt: number;
  /** V42: the plan purchase whose stored confirmation the sign-in was started to read. */
  confirmation?: string;
}

/** Server-side state. The browser only ever holds the random session id. */
export interface SessionStore {
  get(id: string): Promise<Session | undefined>;
  set(session: Session, ttlSeconds: number): Promise<void>;
  /**
   * Records activity: sets `lastSeenAt` and restarts the idle expiry, atomically, and never writes
   * anything else. Tokens are written only by `set`, which only the refresher's lock holder calls,
   * so a stale copy can never bring back a rotated-away refresh token. A missing session stays missing.
   */
  touch(id: string, lastSeenAt: number, ttlSeconds: number): Promise<void>;
  /** Deletes the session and its acting context. */
  delete(id: string): Promise<void>;
  /** The live sessions of one person (every device), for "sign out everywhere" and account deletion. */
  sessionsOf(userId: string): Promise<Session[]>;
  /** The acting context of the session, if the accountant opened a client. */
  getActing(sessionId: string): Promise<ActingContext | undefined>;
  setActing(sessionId: string, acting: ActingContext, ttlSeconds: number): Promise<void>;
  deleteActing(sessionId: string): Promise<void>;
  putLogin(state: string, attempt: LoginAttempt, ttlSeconds: number): Promise<void>;
  /** Returns the attempt and removes it: a state value works once. */
  takeLogin(state: string): Promise<LoginAttempt | undefined>;
}

export function randomId(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export class MemorySessionStore implements SessionStore {
  private sessions = new Map<string, { value: Session; expires: number }>();
  private logins = new Map<string, { value: LoginAttempt; expires: number }>();
  private acting = new Map<string, { value: ActingContext; expires: number }>();
  constructor(private now: () => number = Date.now) {}

  async get(id: string) {
    const e = this.sessions.get(id);
    if (!e) return undefined;
    if (e.expires <= this.now()) {
      this.sessions.delete(id);
      return undefined;
    }
    return structuredClone(e.value);
  }
  async set(session: Session, ttlSeconds: number) {
    this.sessions.set(session.id, {
      value: structuredClone(session),
      expires: this.now() + ttlSeconds * 1000,
    });
  }
  async touch(id: string, lastSeenAt: number, ttlSeconds: number) {
    const e = this.sessions.get(id);
    if (!e || e.expires <= this.now()) return;
    e.value.lastSeenAt = lastSeenAt;
    e.expires = this.now() + ttlSeconds * 1000;
  }
  async delete(id: string) {
    this.sessions.delete(id);
    this.acting.delete(id);
  }
  async sessionsOf(userId: string) {
    const live: Session[] = [];
    for (const e of this.sessions.values()) {
      if (e.value.userId === userId && e.expires > this.now()) live.push(structuredClone(e.value));
    }
    return live;
  }
  async getActing(sessionId: string) {
    const e = this.acting.get(sessionId);
    if (!e || e.expires <= this.now()) return undefined;
    return structuredClone(e.value);
  }
  async setActing(sessionId: string, acting: ActingContext, ttlSeconds: number) {
    this.acting.set(sessionId, {
      value: structuredClone(acting),
      expires: this.now() + ttlSeconds * 1000,
    });
  }
  async deleteActing(sessionId: string) {
    this.acting.delete(sessionId);
  }
  async putLogin(state: string, attempt: LoginAttempt, ttlSeconds: number) {
    this.logins.set(state, { value: attempt, expires: this.now() + ttlSeconds * 1000 });
  }
  async takeLogin(state: string) {
    const e = this.logins.get(state);
    this.logins.delete(state);
    if (!e || e.expires <= this.now()) return undefined;
    return e.value;
  }
  size() {
    return this.sessions.size;
  }
}

/**
 * Read-modify-write in Redis, atomic: replaces only the `lastSeenAt` number inside the stored JSON
 * text and restarts the expiry. It edits the text instead of decoding it, so nothing else (token
 * strings, empty role lists) can change. Does nothing when the key is gone.
 */
const TOUCH_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local updated, n = string.gsub(raw, '"lastSeenAt":%-?%d+', '"lastSeenAt":' .. ARGV[1], 1)
if n == 0 then return 0 end
redis.call('SET', KEYS[1], updated, 'EX', tonumber(ARGV[2]))
return 1
`;

/**
 * How long the per-person index of session ids lives after its last write. Every token refresh writes the session (at
 * least every access token lifetime while it is used), so an index outlives its sessions; ids of ended sessions in it
 * are skipped on read and removed on delete.
 */
const USER_INDEX_TTL_SECONDS = 24 * 3600;

export class RedisSessionStore implements SessionStore {
  constructor(
    private redis: Redis,
    private prefix = 'bff:',
  ) {}

  async get(id: string) {
    const raw = await this.redis.get(`${this.prefix}sess:${id}`);
    return raw ? (JSON.parse(raw) as Session) : undefined;
  }
  async set(session: Session, ttlSeconds: number) {
    const index = `${this.prefix}user:${session.userId}`;
    await this.redis
      .multi()
      .set(
        `${this.prefix}sess:${session.id}`,
        JSON.stringify(session),
        'EX',
        Math.max(1, Math.floor(ttlSeconds)),
      )
      .sadd(index, session.id)
      .expire(index, USER_INDEX_TTL_SECONDS)
      .exec();
  }
  async sessionsOf(userId: string) {
    const index = `${this.prefix}user:${userId}`;
    const ids = await this.redis.smembers(index);
    if (ids.length === 0) return [];
    const raws = await this.redis.mget(ids.map((id) => `${this.prefix}sess:${id}`));
    const live: Session[] = [];
    const gone: string[] = [];
    raws.forEach((raw, i) => {
      if (raw) live.push(JSON.parse(raw) as Session);
      else gone.push(ids[i] as string);
    });
    if (gone.length > 0) await this.redis.srem(index, ...gone);
    return live.filter((s) => s.userId === userId);
  }
  async touch(id: string, lastSeenAt: number, ttlSeconds: number) {
    await this.redis.eval(
      TOUCH_SCRIPT,
      1,
      `${this.prefix}sess:${id}`,
      String(Math.trunc(lastSeenAt)),
      String(Math.max(1, Math.floor(ttlSeconds))),
    );
  }
  async delete(id: string) {
    const raw = await this.redis.get(`${this.prefix}sess:${id}`);
    const userId = raw ? (JSON.parse(raw) as Session).userId : undefined;
    await this.redis.del(`${this.prefix}sess:${id}`, `${this.prefix}acting:${id}`);
    if (userId) await this.redis.srem(`${this.prefix}user:${userId}`, id);
  }
  async getActing(sessionId: string) {
    const raw = await this.redis.get(`${this.prefix}acting:${sessionId}`);
    return raw ? (JSON.parse(raw) as ActingContext) : undefined;
  }
  async setActing(sessionId: string, acting: ActingContext, ttlSeconds: number) {
    await this.redis.set(
      `${this.prefix}acting:${sessionId}`,
      JSON.stringify(acting),
      'EX',
      Math.max(1, Math.floor(ttlSeconds)),
    );
  }
  async deleteActing(sessionId: string) {
    await this.redis.del(`${this.prefix}acting:${sessionId}`);
  }
  async putLogin(state: string, attempt: LoginAttempt, ttlSeconds: number) {
    await this.redis.set(`${this.prefix}login:${state}`, JSON.stringify(attempt), 'EX', ttlSeconds);
  }
  async takeLogin(state: string) {
    const raw = await this.redis.getdel(`${this.prefix}login:${state}`);
    return raw ? (JSON.parse(raw) as LoginAttempt) : undefined;
  }
}

/**
 * Ends the BFF sessions of a person on every device once identity has ended theirs (sign out everywhere, account deletion),
 * or only those of one identity session (`sid`), so a device signed out from "Your devices" does not keep working until its
 * access token runs out (P09). Returns how many ended.
 */
export async function endSessionsOf(
  store: SessionStore,
  userId: string,
  sid?: string,
): Promise<number> {
  const sessions = await store.sessionsOf(userId);
  const ended = sid === undefined ? sessions : sessions.filter((s) => s.sid === sid);
  await Promise.all(ended.map((s) => store.delete(s.id)));
  return ended.length;
}
