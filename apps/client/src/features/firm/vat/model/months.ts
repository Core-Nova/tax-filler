import type { VatMonthItem, VatMonthView, VatOutcome } from './types';

/** `YYYY-MM`, the key of a VAT month. */
export const isMonth = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** The month `by` months after (or before) a month. */
export function shiftMonth(month: string, by: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  const index = year * 12 + (number - 1) + by;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The month whose return is due next: the one before the month of `today` (`YYYY-MM-DD`). */
export const monthToFile = (today: string): string => shiftMonth(today.slice(0, 7), -1);

/** `11.2026`: how accountants write a tax period. */
export const monthLabel = (month: string): string => `${month.slice(5, 7)}.${month.slice(0, 4)}`;

export const yearOfMonth = (month: string): string => month.slice(0, 4);

/** The first day after which the month is late, or false without a due date: a filed month is never late. */
export function isLate(
  due: { date: string } | null,
  status: string | null | undefined,
  today: string,
): boolean {
  return due !== null && status !== 'filed' && today > due.date;
}

const OUTCOMES = ['to_pay', 'to_refund', 'carried_over', 'nothing_due'];

/** The amount a result is about, and the copy key of its sentence; an outcome this version does not know has no amount. */
export function outcomeLine(outcome: VatOutcome): { key: string; amount: string | null } {
  const code = outcome.outcome.toLowerCase();
  const key = OUTCOMES.includes(code) ? code : 'other';
  const amounts: Record<string, string> = {
    to_pay: outcome.payable,
    to_refund: outcome.refundRequested,
    carried_over: outcome.carriedAfter,
  };
  return { key: `firm.vat.outcome.${key}`, amount: amounts[key] ?? null };
}

const MISSING = [
  'draft_entries',
  'duplicate_entries',
  'previous_month_open',
  'representative',
  'no_entries',
];

/** The copy key of something a month still misses; a code this version does not know gets a general sentence. */
export const missingKey = (code: string): string =>
  `firm.vat.missing.${MISSING.includes(code) ? code : 'other'}`;

/** How many things stop the filing of a month: what is missing and blocks, and the findings of the return. */
export function blockersOf(result: VatMonthItem['result']): number {
  if (!result) return 0;
  return result.missing.filter((m) => m.blocking).length + result.blockingFindings;
}

/** The number on the Checks tab: what blocks the month, the engine that did not answer included. */
export function checksCount(view: VatMonthView): number {
  const findings = view.return?.findings.filter((f) => f.severity === 'blocks_filing').length ?? 0;
  return view.missing.filter((m) => m.blocking).length + findings + (view.engineProblem ? 1 : 0);
}
