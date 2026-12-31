import type { components } from '@taxfiller/api-types';
import { formatDate, formatTime } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { PLAN_TEXT_VERSIONS } from './texts';

type Schemas = components['schemas'];

/** One paid plan purchase as the BFF answers it (`GET /api/v1/plan-purchases`, V14). Money is a decimal string. */
export type PlanPurchase = Schemas['PlanPurchase'];
export type PlanPurchaseBody = Schemas['PlanPurchaseInput'];
/** One plan on offer (`GET /api/v1/plans`, V31): key, price as a decimal string, term in days, version of its terms. */
export type PlanOffer = Schemas['PlanOffer'];
export type PlanWithdrawalBody = Schemas['PlanWithdrawalInput'];
export type PlanTrader = Schemas['PlanTrader'];
export type PlanOfferTexts = Schemas['PlanOfferTexts'];
export type PlanMoney = Schemas['PlanMoney'];
export type PlanClosingItem = Schemas['PlanClosingItem'];

/** The return a one-return plan is bought for (V42). */
export interface PlanReturn {
  taxYear: number;
  country: string;
}

/** The two boxes of the purchase consent: both ticked starts the service at once, neither starts it after the period. */
export interface PurchaseConsentValue {
  request: boolean;
  acknowledgement: boolean;
}

export const NO_CONSENT: PurchaseConsentValue = { request: false, acknowledgement: false };

/** Billing takes both or neither; one box alone is not a state the purchase may be sent in. */
export const consentIsComplete = (v: PurchaseConsentValue): boolean =>
  v.request === v.acknowledgement;

/**
 * The body of `POST /api/v1/plan-purchases`: the plan, and for an early start both text versions. `null` while only one
 * box is ticked (the purchase button stays off). `termsVersion` is the version of the plan's terms the person was shown.
 */
export function purchaseBody(
  planKey: string,
  consent: PurchaseConsentValue,
  termsVersion?: string,
  target?: PlanReturn,
): PlanPurchaseBody | null {
  if (!consentIsComplete(consent)) return null;
  const base: PlanPurchaseBody = {
    planKey,
    ...(termsVersion === undefined ? {} : { termsVersion }),
    ...target,
  };
  if (!consent.request) return base;
  return {
    ...base,
    expressRequest: { textVersion: PLAN_TEXT_VERSIONS.request },
    withdrawalAcknowledgement: { textVersion: PLAN_TEXT_VERSIONS.acknowledgement },
  };
}

/** What billing-service takes as a name, so the receipt can print it: letters, spaces, dots, apostrophes and hyphens. */
const PERSON_NAME = /^\p{L}[\p{L}\p{M} .'’-]{0,119}$/u;

/** The name as it goes into the statement: trimmed and single-spaced. */
export const statementName = (typed: string): string => typed.trim().replace(/\s+/g, ' ');

/** The message key of what is wrong with the name in the statement, or `undefined` when it can be sent. */
export function nameProblem(typed: string) {
  const name = statementName(typed);
  if (name === '') return 'plans.confirm.nameMissing' as const;
  return PERSON_NAME.test(name) ? undefined : ('plans.confirm.nameInvalid' as const);
}

/** The body of the withdrawal statement: the version of the text the person confirmed and the name they gave in it. */
export const withdrawalBody = (name: string): PlanWithdrawalBody => ({
  statementVersion: PLAN_TEXT_VERSIONS.statement,
  consumerName: statementName(name),
});

export const isWithdrawn = (p: PlanPurchase): boolean =>
  p.status === 'withdrawn' || p.withdrawal !== undefined;

export const isEnded = (p: PlanPurchase): boolean => p.status === 'ended' || p.ending !== undefined;

/** A plan performed with one prepared return: the person says which return before ordering (V42). */
export const needsReturn = (offer: PlanOffer): boolean => offer.type === 'one_return';

/** What the buyer is told in their language; billing always sends both. */
export const offerTexts = (offer: PlanOffer, lang: Language): PlanOfferTexts | undefined =>
  offer.texts?.[lang];

/** The message key of billing's refusal of the named return (`taxYear`, `country`), if it is one. */
export function returnErrorKey(errors: readonly { field: string; code: string }[]) {
  const named = errors.filter((e) => e.field === 'taxYear' || e.field === 'country');
  if (named.some((e) => e.code === 'required')) return 'plans.checkout.error.returnRequired';
  if (named.some((e) => e.code === 'not_allowed')) return 'plans.checkout.error.returnNotAllowed';
  return undefined;
}

/** A refusal about a contract that is over or cannot be performed early (409). */
export function contractErrorKey(code: string) {
  if (code === 'plan_ended') return 'plans.error.ended' as const;
  if (code === 'plan_withdrawn') return 'plans.error.withdrawn' as const;
  if (code === 'plan_ends_with_term') return 'plans.error.endsWithTerm' as const;
  return undefined;
}

/** `YYYY-MM-DD` of a moment in Europe/Sofia, where the withdrawal period is counted. */
export function sofiaDay(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Sofia',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** The last day the person may withdraw: `withdrawalEndsAt` is the first instant after the period, so a second before. */
export function lastWithdrawalDay(withdrawalEndsAt: string): string {
  const end = new Date(withdrawalEndsAt);
  if (Number.isNaN(end.getTime())) return withdrawalEndsAt;
  return sofiaDay(new Date(end.getTime() - 1000).toISOString());
}

/** The message key for a withdrawal that failed, or `undefined` to let `errorText` say it. */
export function withdrawalErrorKey(code: string) {
  if (code === 'withdrawal_period_over') return 'plans.error.periodOver' as const;
  if (code === 'withdrawal_right_ended') return 'plans.error.rightEnded' as const;
  if (code === 'unknown_version') return 'plans.error.unknownVersion' as const;
  return contractErrorKey(code);
}

/** The message key for a purchase that failed; `plan_terms_changed` is not an error text (the checkout asks again). */
export function checkoutErrorKey(code: string) {
  if (code === 'validation_failed') return 'plans.checkout.error.invalid' as const;
  if (code === 'unknown_plan') return 'plans.checkout.error.unknownPlan' as const;
  if (code === 'unknown_version') return 'plans.checkout.error.unknownVersion' as const;
  if (code === 'required') return 'plans.checkout.error.required' as const;
  return undefined;
}

/** `owed`, `paid` or `failed` (an open enum): the message key of the refund's state, none for anything else. */
export function refundStatusKey(status: string | undefined) {
  if (status === 'owed') return 'plans.refund.owed' as const;
  if (status === 'paid') return 'plans.refund.paid' as const;
  if (status === 'failed') return 'plans.refund.failed' as const;
  return undefined;
}

/** "21.12.2026, 12:00": the day and time of a moment in Europe/Sofia, where the period is counted. */
export const whenText = (iso: string, lang: Language): string =>
  `${formatDate(sofiaDay(iso), lang)}, ${formatTime(iso)}`;

/** V31: an active purchase whose price is still to be paid on the provider's page. */
export const isPaymentDue = (p: PlanPurchase): boolean =>
  p.payment?.status === 'due' && p.status === 'active' && !isWithdrawn(p);

/** `due` or `paid` (an open enum): the message key of where the payment stands, none for anything else. */
export function paymentStatusKey(status: string | undefined) {
  if (status === 'due') return 'plans.payment.due' as const;
  if (status === 'paid') return 'plans.payment.paid' as const;
  return undefined;
}

/** The provider's way back (`/account?payment=paid|cancelled`, V31); anything else is ignored. */
export type PaymentReturn = 'paid' | 'cancelled';

export function paymentReturnOf(value: string | string[] | undefined): PaymentReturn | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v === 'paid' || v === 'cancelled' ? v : undefined;
}

/** The message key for a checkout that could not be opened, or `undefined` to let `errorText` say it. */
export function payErrorKey(code: string) {
  if (code === 'payment_not_due') return 'plans.payment.error.notDue' as const;
  if (code === 'provider_unavailable') return 'plans.payment.error.unavailable' as const;
  if (code === 'bad_checkout_url') return 'plans.payment.error.unavailable' as const;
  return undefined;
}
