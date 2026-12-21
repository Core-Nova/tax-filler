import type { AdminRefundsClient, RefundPageQuery } from '../clients/adminRefunds.js';
import type { UpstreamResponse } from '../upstream.js';
import { mayUse } from './adminAccess.js';
import type { AdminPrincipal } from './adminProxy.js';

/** The BFF's own role check refused: the same deny reason the services give. */
const FORBIDDEN: UpstreamResponse = { status: 403, body: { code: 'staff_role_required' } };

/**
 * Paid-plan refunds in the admin panel (V40): forwards to billing-service with the admin's own token after the BFF's
 * role check (the holders of `plans.refunds`: ADMIN). billing checks the permission again, records the decision and
 * keeps who recorded a payment (`act.sub`, else `sub`); it answers 404 while `billing.withdrawal` is off.
 */
export class AdminRefundsService {
  constructor(private readonly billing: AdminRefundsClient) {}

  waiting(who: AdminPrincipal, query: RefundPageQuery) {
    return this.guard(who, () => this.billing.waiting(who.token, query));
  }

  ofAccount(who: AdminPrincipal, accountId: string, query: RefundPageQuery) {
    return this.guard(who, () => this.billing.ofAccount(who.token, accountId, query));
  }

  /** Recorded paid: 204 (the panel reads the list again); a refusal keeps billing's status and code. */
  async recordPaid(
    who: AdminPrincipal,
    accountId: string,
    purchaseId: string,
    reference: string,
  ): Promise<UpstreamResponse> {
    const res = await this.guard(who, () =>
      this.billing.recordPaid(who.token, accountId, purchaseId, reference),
    );
    return res.status >= 200 && res.status < 300 ? { status: 204, body: undefined } : res;
  }

  private guard(who: AdminPrincipal, call: () => Promise<UpstreamResponse>) {
    return mayUse(who.roles, 'refunds') ? call() : Promise.resolve(FORBIDDEN);
  }
}
