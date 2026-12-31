import type { PlansClient } from '../clients/plans.js';
import { OWNER_IN_PERSON } from '../models/delegation.js';
import type { Failure, Outcome } from '../models/finish.js';
import type {
  PlanCaller,
  PlanCheckoutLink,
  PlanClosingCheck,
  PlanConfirmation,
  PlanLanguage,
  PlanTermsText,
  PlanOfferList,
  PlanPurchase,
  PlanPurchaseInput,
  PlanPurchaseList,
  PlanWithdrawalInput,
} from '../models/plans.js';
import { attempt, failureOf, isSuccess } from './upstreamOutcome.js';

/** V31: billing's 503 when the payment provider cannot be reached (relayed, not turned into 502). */
const PROVIDER_UNAVAILABLE = 'provider_unavailable';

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

  /**
   * V31: the payment provider's hosted page for the purchase's price; card data is typed only there. Billing decides
   * whether anything is due (409 `payment_not_due`) and whether a provider takes plan payments (404).
   */
  checkout(who: PlanCaller, id: string): Promise<Outcome<PlanCheckoutLink>> {
    // the provider being down is billing's own 503 `provider_unavailable`, relayed so the app can say "try again shortly"
    return this.run(who, () => this.client.checkout(who.token, id), PROVIDER_UNAVAILABLE);
  }

  /** V42: the plan's own terms at the version sold now. */
  terms(
    who: PlanCaller,
    key: string,
    version: string,
    language: PlanLanguage,
  ): Promise<Outcome<PlanTermsText>> {
    return this.run(who, () => this.client.terms(who.token, key, version, language));
  }

  /** V42: the stored confirmation of one purchase; billing answers 404 for another account's. */
  confirmation(
    who: PlanCaller,
    id: string,
    language: PlanLanguage,
  ): Promise<Outcome<PlanConfirmation>> {
    return this.run(who, () => this.client.confirmation(who.token, id, language));
  }

  /** V42: ends the contract; billing computes the refund. */
  end(who: PlanCaller, id: string): Promise<Outcome<PlanPurchase>> {
    return this.run(who, () => this.client.end(who.token, id));
  }

  /** V42: what still runs or is owed before the account is deleted. */
  closingCheck(who: PlanCaller): Promise<Outcome<PlanClosingCheck>> {
    return this.run(who, () => this.client.closingCheck(who.token));
  }

  private async run<T>(
    who: PlanCaller,
    call: () => ReturnType<PlansClient['list']>,
    relayed503?: string,
  ): Promise<Outcome<T>> {
    if (!(await this.options.enabled(who.userId, who.roles))) return NOT_FOUND;
    if (who.acting) return OWNER_IN_PERSON;
    const res = await attempt(call);
    if (
      res.status === 503 &&
      relayed503 &&
      (res.body as { code?: unknown } | undefined)?.code === relayed503
    )
      return { ok: false, status: 503, code: relayed503 };
    if (!isSuccess(res)) return failureOf(res);
    return { ok: true, status: res.status, value: res.body as T };
  }
}
