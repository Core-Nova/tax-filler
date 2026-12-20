import type { PlansClient } from '../clients/plans.js';
import type { Failure, Outcome } from '../models/finish.js';
import type {
  PlanCaller,
  PlanPurchase,
  PlanPurchaseInput,
  PlanPurchaseList,
  PlanWithdrawalInput,
} from '../models/plans.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** Flag off: the routes behave as if they did not exist (and billing is not asked). */
const NOT_FOUND: Failure = { ok: false, status: 404, code: 'not_found' };
/** The same deny reason billing gives a delegated token. */
const IN_PERSON: Failure = { ok: false, status: 403, code: 'owner_in_person_required' };

export interface PlansOptions {
  /** Whether the flag `billing.withdrawal` is on for this person. */
  enabled: (userId: string, roles: string[]) => Promise<boolean>;
}

/**
 * The person's paid plans and the function to withdraw from the contract (V14): billing-service decides (the account
 * is the token `sub`, in person, flag `billing.withdrawal`); the BFF hides the routes while the flag is off, refuses
 * them while an accountant acts for a client, and passes the answers on. The refund amount is billing's decimal string,
 * never recomputed here. Nothing is logged.
 */
export class PlansService {
  constructor(
    private client: PlansClient,
    private options: PlansOptions,
  ) {}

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
    if (who.acting) return IN_PERSON;
    const res = await attempt(call);
    if (!isSuccess(res)) return failureOf(res);
    return { ok: true, status: res.status, value: res.body as T };
  }
}
