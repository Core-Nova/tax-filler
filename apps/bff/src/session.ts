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
}

export interface LoginAttempt {
  verifier: string;
  createdAt: number;
}

/** Server-side state. The browser only ever holds the random session id. */
export interface SessionStore {
  get(id: string): Promise<Session | undefined>;
  set(session: Session, ttlSeconds: number): Promise<void>;
  delete(id: string): Promise<void>;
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
  async delete(id: string) {
    this.sessions.delete(id);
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
    await this.redis.set(
      `${this.prefix}sess:${session.id}`,
      JSON.stringify(session),
      'EX',
      Math.max(1, Math.floor(ttlSeconds)),
    );
  }
  async delete(id: string) {
    await this.redis.del(`${this.prefix}sess:${id}`);
  }
  async putLogin(state: string, attempt: LoginAttempt, ttlSeconds: number) {
    await this.redis.set(`${this.prefix}login:${state}`, JSON.stringify(attempt), 'EX', ttlSeconds);
  }
  async takeLogin(state: string) {
    const raw = await this.redis.getdel(`${this.prefix}login:${state}`);
    return raw ? (JSON.parse(raw) as LoginAttempt) : undefined;
  }
}
