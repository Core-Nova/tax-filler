import type { IdentityAccountClient } from '../clients/account.js';
import type { Outcome } from '../models/finish.js';
import type { UpstreamResponse } from '../upstream.js';
import { asObject, attempt, passThrough } from './upstreamOutcome.js';

/** The identity page that starts a Google link (identity's `GooglePageController`). */
const LINK_PATH = '/login/google/link';

const run = async (call: () => Promise<UpstreamResponse>): Promise<Outcome<unknown>> =>
  passThrough(await attempt(call));

/**
 * Sessions and account deletion, passed on to identity-service with the caller's own token. Identity
 * decides: owner only, fresh password for the deletion. The password goes through and is never kept
 * or logged (this class has no logger).
 */
export class AccountService {
  /**
   * @param linkOrigin the identity issuer (public address): a link ticket address is returned only when it
   *   points there, so a compromised or misconfigured upstream cannot turn the route into an open redirect.
   */
  constructor(
    private identity: IdentityAccountClient,
    private linkOrigin?: string,
  ) {}

  sessions(token: string) {
    return run(() => this.identity.sessions(token));
  }
  revokeSession(token: string, sessionId: string) {
    return run(() => this.identity.revokeSession(token, sessionId));
  }
  signOutEverywhere(token: string) {
    return run(() => this.identity.signOutEverywhere(token));
  }
  deleteAccount(token: string, password: string) {
    return run(() => this.identity.deleteAccount(token, password));
  }

  signInMethods(token: string) {
    return run(() => this.identity.signInMethods(token));
  }
  unlinkGoogle(token: string) {
    return run(() => this.identity.unlinkGoogle(token));
  }

  /** Starts linking Google; the address identity answers is checked before it reaches the browser. */
  async startGoogleLink(token: string): Promise<Outcome<unknown>> {
    const outcome = await run(() => this.identity.startGoogleLink(token));
    if (!outcome.ok) return outcome;
    const value = asObject(outcome.value);
    const url = typeof value.url === 'string' ? value.url : '';
    if (!this.isLinkAddress(url) || typeof value.expiresAt !== 'string') {
      return { ok: false, status: 502, code: 'upstream_error' };
    }
    return { ok: true, status: outcome.status, value: { url, expiresAt: value.expiresAt } };
  }

  private isLinkAddress(url: string): boolean {
    if (!this.linkOrigin) return false;
    try {
      const parsed = new URL(url);
      return (
        parsed.origin === new URL(this.linkOrigin).origin &&
        parsed.pathname === LINK_PATH &&
        !parsed.username &&
        !parsed.password
      );
    } catch {
      return false;
    }
  }
}
