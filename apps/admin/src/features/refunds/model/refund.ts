import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

/** `GET /api/admin/plan-refunds` and `.../accounts/{accountId}/plan-purchases` (bff.yaml, V40): ids, money, dates, statuses. */
export type PlanPurchase = components['schemas']['AdminPlanPurchase'];
export type PlanPurchasePage = components['schemas']['AdminPlanPurchasePage'];

/** The payment reference as billing-service takes it: letters, digits and `.-_`, at most 64, no spaces. */
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const REFERENCE_MAX = 64;

/** Why a payment reference is not sent (the BFF and billing refuse the same); undefined when it is fine. */
export function referenceProblem(value: string): string | undefined {
  if (value.length === 0) return 'Enter the payment reference from the bank or the provider.';
  if (value.length > REFERENCE_MAX) return 'A payment reference is at most 64 characters.';
  if (!REFERENCE.test(value)) {
    return 'Use letters, digits, dot, dash and underscore only, starting with a letter or digit. No spaces.';
  }
  return undefined;
}

/** A refund still waiting to be paid back by hand: owed, or refused by the provider. */
export function isWaiting(purchase: PlanPurchase): boolean {
  return purchase.refundStatus === 'owed' || purchase.refundStatus === 'failed';
}

const REFUND_TEXT: Record<string, string> = {
  owed: 'Owed',
  paid: 'Paid',
  failed: 'Failed: pay by hand',
};

/** Where the refund stands, in words; a purchase without one says why. */
export function refundText(purchase: PlanPurchase): string {
  if (purchase.refundStatus) return REFUND_TEXT[purchase.refundStatus] ?? purchase.refundStatus;
  return purchase.status === 'withdrawn' ? 'Nothing to pay back' : 'No withdrawal';
}

/** The chip class for the refund status (colour from the CSS tokens, the text says it too). */
export function refundTone(purchase: PlanPurchase): string {
  if (purchase.refundStatus === 'paid') return 'chip good';
  if (purchase.refundStatus === 'failed') return 'chip bad';
  if (purchase.refundStatus === 'owed') return 'chip warn';
  return 'chip';
}

const STATUS_TEXT: Record<string, string> = { active: 'Active', withdrawn: 'Withdrawn' };

export function statusText(status: string): string {
  return STATUS_TEXT[status] ?? status;
}

/** `30.00 EUR`: the decimal string as the service sent it, never computed on. */
export function formatMoney(money: { amount: string; currency: string } | undefined): string {
  return money ? `${money.amount} ${money.currency}` : '–';
}

/** `2026-12-21 10:00 UTC` from the service's ISO time; a dash when absent, the raw text when it is not a date. */
export function formatDate(value: string | undefined): string {
  if (!value) return '–';
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return `${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

const COMMON: Record<string, string> = {
  staff_role_required: 'Only the ADMIN role may work with refunds.',
  second_factor_required: 'Sign in again with a second factor to work with refunds.',
  csrf_token_invalid: 'Your session could not be verified. Reload the page and try again.',
  upstream_unavailable: 'The billing service is not reachable. Try again shortly.',
  upstream_error: 'The billing service did not answer. Try again shortly.',
  upstream_timeout: 'The billing service took too long to answer. Try again shortly.',
  audit_unavailable:
    'Your request could not be recorded just now, so nothing was done. Try again shortly.',
};

const LIST: Record<string, string> = {
  not_found:
    'Paid plans are switched off in this environment (flag billing.withdrawal), so there are no refunds to show.',
  validation_failed: 'That page is no longer valid. Load the list again.',
};

const PAY: Record<string, string> = {
  no_refund_owed:
    'Nothing is owed on this purchase: there is no refund, or it was already recorded as paid. Nothing was changed.',
  not_found:
    'This purchase was not found for this account, or paid plans are switched off (flag billing.withdrawal). Nothing was recorded.',
  validation_failed:
    'The payment reference is not valid: letters, digits, dot, dash and underscore only, at most 64, no spaces.',
  invalid:
    'The payment reference is not valid: letters, digits, dot, dash and underscore only, at most 64, no spaces.',
};

/** Plain words for a failed list read ([what] `list`) or a failed "Mark as paid" (`pay`). */
export function problemText(error: unknown, what: 'list' | 'pay'): string {
  if (!(error instanceof ApiError)) return 'The admin service is not reachable.';
  const own = what === 'list' ? LIST : PAY;
  return own[error.code] ?? COMMON[error.code] ?? `The request failed (${error.code}).`;
}
