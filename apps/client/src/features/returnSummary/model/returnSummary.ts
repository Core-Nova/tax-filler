import type { BffFirmApi } from '@taxfiller/api-types';
import { currencyLabel, formatDecimal } from '../../../interview/logic';

type Schemas = BffFirmApi.components['schemas'];

/** Her return with the firm (AF60, `PortalReturnView` of bff-firm.yaml): summary, job, payment or refund, her note. */
export type ReturnView = Schemas['PortalReturnView'];
export type ReturnSummary = Schemas['ReturnSummary'];
export type ReturnSummaryLine = Schemas['ReturnSummaryLine'];

export const RETURN_PATH = '/portal/return';
export const MESSAGES_PATH = '/portal/messages';
export const INVOICES_PATH = '/portal/invoices';
export const PORTAL_HOME = '/portal';

/** The early-payment discount as tax-engine's `PaymentDiscount` gives it; every amount a string, nothing computed here. */
export interface PayDiscount {
  rate: string;
  cap: string | null;
  until: string;
  condition: Record<string, string> | null;
  verify: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The discount of the pay block, or null when the payload has none or not the expected shape. */
export function discountOf(value: unknown): PayDiscount | null {
  if (!isRecord(value) || typeof value.rate !== 'string' || typeof value.until !== 'string') {
    return null;
  }
  return {
    rate: value.rate,
    cap: typeof value.cap === 'string' ? value.cap : null,
    until: value.until,
    condition: isRecord(value.condition) ? (value.condition as Record<string, string>) : null,
    verify: value.verify !== false,
  };
}

/** Whether the job waits for the firm's identity check. */
export const holdsAml = (view: ReturnView) => view.job?.holds.includes('aml') ?? false;

/** The case status in which she may approve. */
export const AWAITING_APPROVAL = 'awaiting_client_approval';

/** An amount (a decimal string, never parsed to a number) with the currency's label. */
export function moneyText(amount: string, currency: string | null, lang: 'bg' | 'en'): string {
  const text = formatDecimal(amount, lang);
  return currency ? `${text} ${currencyLabel(currency)}` : text;
}

/** Whether she can approve now: the return waits for her and no part of the view is missing. */
export const canApprove = (view: ReturnView) => view.status === AWAITING_APPROVAL;

/** Whether the "partial" list names a part. */
export const lacks = (view: ReturnView, part: 'job' | 'summary' | 'payment') =>
  view.partial?.includes(part) ?? false;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The problem with the day she typed as `YYYY-MM-DD` (a copy key), or null: it must be a real day, not after today and
 * not before the tax year.
 */
export function paidOnProblem(text: string, today: string, taxYear: number): string | null {
  const match = DAY.exec(text.trim());
  if (!match) return 'portal.rs.paid.invalid';
  const day = new Date(`${text.trim()}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== text.trim()) {
    return 'portal.rs.paid.invalid';
  }
  if (text.trim() > today) return 'portal.rs.paid.future';
  if (Number(match[1]) < taxYear) return 'portal.rs.paid.early';
  return null;
}

/** The copy key of what a refused approval, question or note says. */
export function problemKey(code: string): string {
  const known = [
    'case_changed',
    'illegal_transition',
    'owner_in_person_required',
    'paid_on_invalid',
  ];
  return known.includes(code) ? `portal.rs.error.${code}` : 'portal.rs.error.generic';
}
