import type { VatMonthItem, VatMonthView, VatOutcome } from './types';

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
