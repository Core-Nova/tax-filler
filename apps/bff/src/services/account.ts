import type { IdentityAccountClient } from '../clients/account.js';
import type { Outcome } from '../models/finish.js';
import type { UpstreamResponse } from '../upstream.js';
import { attempt, passThrough } from './upstreamOutcome.js';

const run = async (call: () => Promise<UpstreamResponse>): Promise<Outcome<unknown>> =>
  passThrough(await attempt(call));

/**
 * Sessions and account deletion, passed on to identity-service with the caller's own token. Identity
 * decides: owner only, fresh password for the deletion. The password goes through and is never kept
 * or logged (this class has no logger).
 */
export class AccountService {
  constructor(private identity: IdentityAccountClient) {}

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
}
