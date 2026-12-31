import type { AccountantClient, AccountantDecision } from '../clients/accountants.js';
import type { UpstreamResponse } from '../upstream.js';
import { mayUse } from './adminAccess.js';
import type { AdminPrincipal } from './adminProxy.js';
import { attempt, passThrough } from './upstreamOutcome.js';

/** The BFF's own role check refused: the same deny reason the services give (catalogue `staff_role_required`). */
const FORBIDDEN: UpstreamResponse = { status: 403, body: { code: 'staff_role_required' } };

/**
 * Accountant verification for the admin panel (N01): support and admins see the queue, only admins decide (a decision
 * changes roles). Checked here first and again by identity-service, which also wants the second factor.
 */
export class AdminAccountantService {
  constructor(private identity: AccountantClient) {}

  queue(who: AdminPrincipal, status: string | undefined) {
    if (!mayUse(who.roles, 'users')) return Promise.resolve(FORBIDDEN);
    return this.identity.queue(who.token, status);
  }

  decide(
    who: AdminPrincipal,
    userId: string,
    decision: AccountantDecision,
    reason: string | undefined,
  ) {
    if (!mayUse(who.roles, 'users.roles')) return Promise.resolve(FORBIDDEN);
    if (decision !== 'approve' && reason === undefined) {
      return Promise.resolve({ status: 400, body: { code: 'reason_required' } });
    }
    return this.identity.decide(
      who.token,
      userId,
      decision,
      decision === 'approve' ? undefined : reason,
    );
  }
}

interface AcceptedDocument {
  document: string;
  version: string;
}

/** What the person submits; `acceptances` holds the accountant terms (V46). */
interface Application {
  displayName: string;
  registrationNumber?: string | null;
  acceptances?: AcceptedDocument[];
}

/** The person's own accountant profile (N01), passed on to identity-service with their own token. */
export class AccountantProfileService {
  constructor(private identity: AccountantClient) {}

  async get(token: string) {
    return passThrough(await attempt(() => this.identity.myProfile(token)));
  }

  async submit(token: string, application: Application) {
    return passThrough(await attempt(() => this.identity.submitProfile(token, application)));
  }

  /** V46: the accountant terms the person accepted, and whether they still have to. */
  async acceptances(token: string) {
    return passThrough(await attempt(() => this.identity.myAcceptances(token)));
  }

  async accept(token: string, body: { acceptances: AcceptedDocument[] }) {
    return passThrough(await attempt(() => this.identity.accept(token, body)));
  }

  /** The account tier (AC02): `personal` or `accountant`, the upgrade request and whether a downgrade is possible. */
  async tier(token: string) {
    return passThrough(await attempt(() => this.identity.myTier(token)));
  }

  /** The upgrade request: an accountant profile, pending until staff approve it. */
  async upgrade(token: string, application: Application) {
    return passThrough(await attempt(() => this.identity.upgradeTier(token, application)));
  }

  /** Back to a personal account; identity refuses while clients' grants run or the person is a firm partner (409). */
  async downgrade(token: string) {
    return passThrough(await attempt(() => this.identity.downgradeTier(token)));
  }
}
