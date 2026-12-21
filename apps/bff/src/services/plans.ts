import type { PlansClient } from '../clients/plans.js';
import { OWNER_IN_PERSON } from '../models/delegation.js';
import type { Failure, Outcome } from '../models/finish.js';
import type {
  PlanCaller,
  PlanOfferList,
  PlanPurchase,
  PlanPurchaseInput,
  PlanPurchaseList,
  PlanWithdrawalInput,
} from '../models/plans.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** Flag off: the routes behave as if they did not exist (and billing is not asked). */
const NOT_FOUND: Failure = { ok: false, status: 404, code: 'not_found' };

export interface PlansOptions {
  /** Whether the flag `billing.withdrawal` is on for this person. */
  enabled: (userId: string, roles: string[]) => Promise<boolean>;
}

/**
 * The plans on offer (V31), the person's paid plans and the function to withdraw from the contract (V14): billing-service decides (the account
 * is the token `sub`, in person, flag `billing.withdrawal`); the BFF hides the routes while the flag is off, refuses
 * them while an accountant acts for a client, and passes the answers on. The refund amount is billing's decimal string,
 * never recomputed here. Nothing is logged.
 */
export class PlansService {
  constructor(
    private client: PlansClient,
    private options: PlansOptions,
  ) {}

  /** The plans on offer now (V31): key, decimal price, term and terms version, as billing answers them. */
  offers(who: PlanCaller): Promise<Outcome<PlanOfferList>> {
    return this.run(who, () => this.client.offers(who.token));
  }

  list(who: PlanCaller): Promise<Outcome<PlanPurchaseList>> {
    return this.run(who, () => this.client.list(who.token));
  }

  purchase(
    who: PlanCaller,
    body: PlanPurchaseInput,
    idempotencyKey: string | undefined,
  ): Promise<Outcome<PlanPurchase>> {
    return this.run(who, () => this.client.purchase(who.token, body, idempotencyKey));
  }

  withdraw(who: PlanCaller, id: string, body: PlanWithdrawalInput): Promise<Outcome<PlanPurchase>> {
    return this.run(who, () => this.client.withdraw(who.token, id, body));
  }

  private async run<T>(
    who: PlanCaller,
    call: () => ReturnType<PlansClient['list']>,
  ): Promise<Outcome<T>> {
    if (!(await this.options.enabled(who.userId, who.roles))) return NOT_FOUND;
    if (who.acting) return OWNER_IN_PERSON;
    const res = await attempt(call);
    if (!isSuccess(res)) return failureOf(res);
    return { ok: true, status: res.status, value: res.body as T };
  }
}
