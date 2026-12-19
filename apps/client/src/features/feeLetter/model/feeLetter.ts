import type { BffFirmApi } from '@taxfiller/api-types';
import { formatDate } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { formatMoney } from '../../finish';

type Schemas = BffFirmApi.components['schemas'];

/** The fee-change letter of a proposal (practice-service `FeeLetter`, passed on by the BFF). */
export type FeeLetter = Schemas['FirmFeeLetter'];
export type FeeLetterLine = Schemas['FirmFeeLetterLine'];
export type FeeLetterPage = Schemas['FirmFeeLetterPage'];

/** One line of the letter as text: the amounts are regrouped from their decimal strings, never parsed. */
export interface FeeLetterRow {
  key: string;
  /** The service's name when the caller knows it, else its key. */
  service: string;
  /** `01.01.2027 - 31.12.2027`, or `from 01.01.2027` when the period is open. */
  period: { from: string; to?: string };
  previousFee: string;
  newFee: string;
  appliesFrom: string;
}

/** A line's `from` date with the field name the service uses for it in a refusal (`lines[0].from`). */
const NOTICE_FIELD = /^lines\[(\d+)\]\.from$/;

/** The text of one amount in its own currency (the currency of the line's year). */
const moneyText = (money: { amount: string; currency: string }, lang: Language) =>
  formatMoney(money.amount, money.currency, lang);

/** The letter's lines as rows of text. `serviceName` turns a service key into the firm's name for it. */
export function feeLetterRows(
  letter: FeeLetter,
  lang: Language,
  serviceName: (key: string) => string = (key) => key,
): FeeLetterRow[] {
  return letter.lines.map((line, index) => ({
    key: `${String(index)}-${line.serviceKey}`,
    service: serviceName(line.serviceKey),
    period: {
      from: formatDate(line.periodFrom, lang),
      ...(line.periodTo ? { to: formatDate(line.periodTo, lang) } : {}),
    },
    previousFee: moneyText(line.previousFee, lang),
    newFee: moneyText(line.newFee, lang),
    appliesFrom: formatDate(line.effectiveFrom, lang),
  }));
}

/**
 * The indexes of the proposal lines whose start date a fee change was refused for (`notice_period` on
 * `lines[i].from`): the screen shows the message next to that date.
 */
export function noticePeriodLines(errors: readonly { field: string; code: string }[]): number[] {
  return errors.flatMap((error) => {
    const match = error.code === 'notice_period' ? NOTICE_FIELD.exec(error.field) : null;
    return match?.[1] === undefined ? [] : [Number(match[1])];
  });
}

/** A percent as the service takes it: decimal, at most two places, optional minus (the service checks -50 to 100). */
export const PERCENT = /^-?\d{1,3}(\.\d{1,2})?$/;

/** The percent as typed: a decimal comma is read as a point. */
export const percentOf = (typed: string): string => typed.trim().replace(',', '.');

/** What a refused fee change shows: a message for the form, or the proposal lines whose date is too soon. */
export type FeeChangeProblem =
  | { kind: 'notice'; lines: number[] }
  | { kind: 'percent' | 'conflict' | 'notDraft' | 'forbidden' | 'failed' };

/** Reads the refusal of `POST /proposals/{id}/fee-change` (status, code, per-field errors). */
export function feeChangeProblem(error: {
  status: number;
  code: string;
  errors: readonly { field: string; code: string }[];
}): FeeChangeProblem {
  const lines = noticePeriodLines(error.errors);
  if (error.code === 'notice_period' || lines.length > 0) return { kind: 'notice', lines };
  if (error.code === 'transition_not_allowed') return { kind: 'notDraft' };
  if (error.status === 409 || error.status === 428) return { kind: 'conflict' };
  if (error.status === 403) return { kind: 'forbidden' };
  if (error.status === 400) return { kind: 'percent' };
  return { kind: 'failed' };
}
