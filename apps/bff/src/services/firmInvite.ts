import type { IdentityFirmInviteClient } from '../clients/firmInvite.js';
import { type Outcome, ok } from '../models/finish.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** What the app gets after joining: the new membership, and whether the session now carries the firm. */
export interface JoinedFirm {
  member: unknown;
  /** True when the session's tokens were renewed, so the firm workspace opens at once. */
  tokenRefreshed: boolean;
}

/** Renews the caller's session tokens; false when that was not possible (no cookie session, refused). */
export type RefreshAfterJoin = () => Promise<boolean>;

/**
 * Joining a firm with the code from the invitation mail. identity-service decides (`firm.join`, the invited address
 * must match; 404 `invitation_not_found`, 409 `already_member`). The code is never logged here.
 */
export class FirmInviteService {
  constructor(private identity: IdentityFirmInviteClient) {}

  async accept(
    token: string,
    code: string,
    refresh: RefreshAfterJoin,
  ): Promise<Outcome<JoinedFirm>> {
    const res = await attempt(() => this.identity.accept(token, code));
    if (!isSuccess(res)) return failureOf(res);
    let tokenRefreshed = false;
    try {
      tokenRefreshed = await refresh();
    } catch {
      // joined, but the renewal did not work now: the next sign-in or refresh brings the firm
    }
    return ok({ member: res.body, tokenRefreshed }, 201);
  }
}
