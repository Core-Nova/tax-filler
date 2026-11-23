import { type OidcClient, newPkce } from '../oidc.js';
import { type Session, type SessionStore, randomId } from '../session.js';
import {
  type RenewSession,
  type SessionRefresher,
  SingleFlightSessionRefresher,
  refreshFailure,
} from '../sessionRefresh.js';
import { isAdminUser } from './adminAccess.js';

export const ADMIN_LOGIN_TTL_SECONDS = 600;

export type CompleteResult =
  { ok: true; session: Session } | { ok: false; reason: 'invalid_state' | 'failed' | 'not_admin' };

export interface AdminSessionOptions {
  idleSeconds: number;
  maxMs: number;
  now?: () => number;
  /** Defaults to in-process single flight; production passes one with the Redis lock. */
  refresher?: SessionRefresher;
}

/** The admin panel's sign-in and session: a second OIDC client, its own store prefix, shorter lifetimes. */
export class AdminSessionService {
  private now: () => number;
  private refresher: SessionRefresher;

  constructor(
    private oidc: OidcClient,
    private store: SessionStore,
    private options: AdminSessionOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.refresher =
      options.refresher ??
      new SingleFlightSessionRefresher(store, {
        idleSeconds: options.idleSeconds,
        namespace: 'admin',
        now: this.now,
      });
  }

  /** Starts a sign-in: remembers the PKCE verifier under a fresh state and returns where to send the browser. */
  async begin(): Promise<{ state: string; url: string }> {
    const state = randomId(24);
    const { verifier, challenge } = newPkce();
    await this.store.putLogin(state, { verifier, createdAt: this.now() }, ADMIN_LOGIN_TTL_SECONDS);
    return { state, url: this.oidc.authorizeUrl(state, challenge) };
  }

  /** Finishes the sign-in. Only users with an admin role get a session. */
  async complete(code: string, state: string): Promise<CompleteResult> {
    const attempt = await this.store.takeLogin(state);
    if (!attempt) return { ok: false, reason: 'invalid_state' };
    try {
      const tokens = await this.oidc.exchangeCode(code, attempt.verifier);
      const identity = await this.oidc.verifyAccessToken(tokens.accessToken);
      if (!isAdminUser(identity.roles)) return { ok: false, reason: 'not_admin' };
      const session: Session = {
        id: randomId(),
        userId: identity.userId,
        roles: identity.roles,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        accessExpiresAt: this.now() + tokens.expiresInSeconds * 1000,
        csrfToken: randomId(24),
        createdAt: this.now(),
        lastSeenAt: this.now(),
      };
      await this.store.set(session, this.options.idleSeconds);
      return { ok: true, session };
    } catch {
      return { ok: false, reason: 'failed' };
    }
  }

  /** The live session for a cookie value, renewed and touched; undefined (and deleted) when it is dead. */
  async authenticate(id: string): Promise<Session | undefined> {
    const stored = await this.store.get(id);
    if (!stored) return undefined;
    const tooOld = this.now() - stored.createdAt > this.options.maxMs;
    // continue with the refresher's session: the one read above may carry a rotated-away token
    const session = tooOld ? undefined : await this.refresher.ensureFresh(stored, this.renew);
    if (!session) {
      await this.store.delete(id);
      return undefined;
    }
    session.lastSeenAt = this.now();
    // activity only: tokens are written by the refresher alone (a stale copy must never be saved)
    await this.store.touch(session.id, session.lastSeenAt, this.options.idleSeconds);
    return session;
  }

  async destroy(id: string | undefined): Promise<void> {
    if (id) await this.store.delete(id);
  }

  /** The renewal the refresher runs (once per session): new tokens, then roles re-read from them. */
  private renew: RenewSession = (session) => this.renewTokens(session);

  private async renewTokens(session: Session): Promise<boolean> {
    if (!session.refreshToken) return false;
    let tokens;
    try {
      tokens = await this.oidc.refresh(session.refreshToken);
    } catch (e) {
      return refreshFailure(e);
    }
    session.accessToken = tokens.accessToken;
    session.refreshToken = tokens.refreshToken ?? session.refreshToken;
    session.accessExpiresAt = this.now() + tokens.expiresInSeconds * 1000;
    try {
      // roles are re-read from the new token, so a revoked role ends the access at the next renewal
      const identity = await this.oidc.verifyAccessToken(tokens.accessToken);
      session.roles = identity.roles;
      return isAdminUser(identity.roles);
    } catch {
      return false;
    }
  }
}
