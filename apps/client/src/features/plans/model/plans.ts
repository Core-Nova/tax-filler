import type { components } from '@taxfiller/api-types';
import { formatDate, formatTime } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { PLAN_TEXT_VERSIONS } from './texts';

type Schemas = components['schemas'];

/** One paid plan purchase as the BFF answers it (`GET /api/v1/plan-purchases`, V14). Money is a decimal string. */
export type PlanPurchase = Schemas['PlanPurchase'];
type PlanPurchaseBody = Schemas['PlanPurchaseInput'];
export type PlanWithdrawalBody = Schemas['PlanWithdrawalInput'];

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
 * box is ticked (the purchase button stays off).
 */
export function purchaseBody(
  planKey: string,
  consent: PurchaseConsentValue,
): PlanPurchaseBody | null {
  if (!consentIsComplete(consent)) return null;
  if (!consent.request) return { planKey };
  return {
    planKey,
    expressRequest: { textVersion: PLAN_TEXT_VERSIONS.request },
    withdrawalAcknowledgement: { textVersion: PLAN_TEXT_VERSIONS.acknowledgement },
  };
}

/** The body of the withdrawal statement: the version of the text the person confirmed. */
export const withdrawalBody = (): PlanWithdrawalBody => ({
  statementVersion: PLAN_TEXT_VERSIONS.statement,
});

export const isWithdrawn = (p: PlanPurchase): boolean =>
  p.status === 'withdrawn' || p.withdrawal !== undefined;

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
  if (code === 'unknown_version') return 'plans.error.unknownVersion' as const;
  return undefined;
}

/** "21.12.2026, 12:00": the day and time of a moment in Europe/Sofia, where the period is counted. */
export const whenText = (iso: string, lang: Language): string =>
  `${formatDate(sofiaDay(iso), lang)}, ${formatTime(iso)}`;
