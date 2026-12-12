import type { IdentityPortalInviteClient } from '../clients/portalInvite.js';
import { type Outcome, ok } from '../models/finish.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** What the app gets after accepting a portal invitation. */
export interface JoinedPortal {
  firmId: string;
  /** The person is a portal contact of the firm now; false while its records have not taken the acceptance over. */
  ready: boolean;
  /** The firm is the active one of the person's next token. */
  active: boolean;
  /** True when the session's tokens were renewed, so the portal opens at once. */
  tokenRefreshed: boolean;
}

/** How long the route waits for the firm to take the acceptance over, and how it waits (tests do not). */
export interface PortalInviteWait {
  attempts: number;
  intervalMs: number;
  sleep: (ms: number) => Promise<void>;
}

const DEFAULT_WAIT: PortalInviteWait = {
  attempts: 8,
  intervalMs: 1000,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * Joining a firm's client portal with the code from the invitation mail. identity-service decides (`firm.join`, the
 * invited address must match; 404 `invitation_not_found`, 409 `already_member`). practice-service then activates the
 * portal access from identity's event, and only after that does a new token carry the firm, so this asks identity a few
 * times before it renews the session. The code is never logged here.
 */
export class PortalInviteService {
  constructor(
    private identity: IdentityPortalInviteClient,
    private wait: PortalInviteWait = DEFAULT_WAIT,
  ) {}

  async accept(
    token: string,
    code: string,
    refresh: () => Promise<boolean>,
  ): Promise<Outcome<JoinedPortal>> {
    const res = await attempt(() => this.identity.accept(token, code));
    if (!isSuccess(res)) return failureOf(res);
    const { firmId } = asObject(res.body);
    if (typeof firmId !== 'string') return { ok: false, status: 502, code: 'upstream_error' };
    const joined = await this.untilContact(token, firmId);
    const active = joined?.active === true;
    let tokenRefreshed = false;
    try {
      if (active) tokenRefreshed = await refresh();
    } catch {
      // accepted, but the renewal did not work now: the next sign-in or refresh opens the portal
    }
    return ok({ firmId, ready: joined !== undefined, active, tokenRefreshed }, 201);
  }

  private async untilContact(token: string, firmId: string) {
    for (let left = this.wait.attempts; left > 0; left -= 1) {
      const found = contactFirm(await attempt(() => this.identity.firms(token)), firmId);
      if (found) return found;
      if (left > 1) await this.wait.sleep(this.wait.intervalMs);
    }
    return undefined;
  }
}

/** The caller's entry for [firmId] when it makes them a portal contact. */
function contactFirm(res: { status: number; body: unknown }, firmId: string) {
  const { items } = asObject(res.body);
  if (!isSuccess(res) || !Array.isArray(items)) return undefined;
  return items
    .map(asObject)
    .find((f) => f.firmId === firmId && Array.isArray(f.roles) && f.roles.includes('contact'));
}
