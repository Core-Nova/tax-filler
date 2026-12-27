/**
 * What the person typed for the quarterly advance tax (TX23), as pure functions: the incomes of each quarter, the contributions
 * and what was paid, and the request made of them. No tax rule here: kinds, percentages, dates and results are the engine's.
 */
import type {
  AdvanceTaxInput,
  AdvanceTaxLayout,
  AdvanceTaxQuarterInput,
} from '@taxfiller/api-types';
import { toAnswerValue } from '../../../interview/logic';

/** One income; the amounts are decimal strings with two places. `withheld`: the payer already kept the tax. */
export interface Income {
  id: string;
  kind: string;
  amount: string;
  withheld: boolean;
  /** What the payer kept; null when the person does not know it. */
  withheldAmount: string | null;
}

/** One quarter as it stands in the form; `contributions` and `paid` are kept as they were typed. */
export interface QuarterDraft {
  incomes: Income[];
  /** An earlier quarter the person had no such income in: different from "not filled in". */
  noIncome: boolean;
  contributions: string;
  paid: string;
}

export interface AdvanceTaxDraft {
  /** The quarter the page is about; null: the one whose date comes next. */
  quarter: number | null;
  quarters: Readonly<Record<number, QuarterDraft>>;
}

type AmountResult = { ok: string } | { error: 'required' | 'not_an_amount' | 'too_large' };
export type MoneyField = 'contributions' | 'paid';

export const EMPTY_DRAFT: AdvanceTaxDraft = { quarter: null, quarters: {} };
const EMPTY_QUARTER: QuarterDraft = { incomes: [], noIncome: false, contributions: '', paid: '' };

/** The engine takes 12 digits before the point; more is a slip of the finger. */
const MOST = 999_999_999;

/** An amount as typed ("1 234,5") as a decimal string, never below zero. */
export function readAmount(raw: string): AmountResult {
  const value = toAnswerValue({ key: 'amount', type: 'MONEY', min: 0, max: MOST } as never, raw);
  if ('ok' in value && typeof value.ok === 'string') return { ok: value.ok };
  const code = 'error' in value ? value.error : '';
  if (code === 'required') return { error: 'required' };
  return { error: code === 'too_large' ? 'too_large' : 'not_an_amount' };
}

export function quarterOf(draft: AdvanceTaxDraft, quarter: number): QuarterDraft {
  return draft.quarters[quarter] ?? EMPTY_QUARTER;
}

export function withQuarter(
  draft: AdvanceTaxDraft,
  quarter: number,
  change: Partial<QuarterDraft>,
): AdvanceTaxDraft {
  const next = { ...quarterOf(draft, quarter), ...change };
  return { ...draft, quarters: { ...draft.quarters, [quarter]: next } };
}

/** The id of the next income of a quarter: also its `ref` in the request, so a finding can name it. */
function nextId(quarter: number, incomes: readonly Income[]): string {
  const used = incomes.map((i) => Number(i.id.split('-')[1]));
  return `q${String(quarter)}-${String(Math.max(0, ...used) + 1)}`;
}

/** The draft with an income added (no id) or changed. */
export function withIncome(
  draft: AdvanceTaxDraft,
  quarter: number,
  income: Omit<Income, 'id'> & { id: string | null },
): AdvanceTaxDraft {
  const { incomes } = quarterOf(draft, quarter);
  const saved: Income = { ...income, id: income.id ?? nextId(quarter, incomes) };
  const known = incomes.some((i) => i.id === saved.id);
  const next = known ? incomes.map((i) => (i.id === saved.id ? saved : i)) : [...incomes, saved];
  return withQuarter(draft, quarter, { incomes: next, noIncome: false });
}

export function withoutIncome(
  draft: AdvanceTaxDraft,
  quarter: number,
  id: string,
): AdvanceTaxDraft {
  const { incomes } = quarterOf(draft, quarter);
  return withQuarter(draft, quarter, { incomes: incomes.filter((i) => i.id !== id) });
}

export function hasIncome(draft: AdvanceTaxDraft): boolean {
  return Object.values(draft.quarters).some((q) => q.incomes.length > 0);
}

/** The day a quarter is declared and paid by: the working day when the engine knows it. */
export function lastDayOf(due: AdvanceTaxLayout['quarters'][number]['due']): string | null {
  return due ? (due.effectiveDue ?? due.due) : null;
}

/**
 * The quarter to show first on the day [today]: the one whose date comes next. In April that is the first quarter, which is
 * declared now, not the second, which has just begun. After the last date it is the quarter without one.
 */
export function currentQuarter(layout: AdvanceTaxLayout, today: string): number {
  const next = layout.quarters.find((q) => (lastDayOf(q.due) ?? '') >= today);
  return (next ?? layout.quarters.at(-1))?.quarter ?? 1;
}

/** An amount field that cannot be sent, by quarter. */
export interface DraftProblem {
  quarter: number;
  field: MoneyField;
}

export interface DraftCheck {
  /** Null while something has to be corrected first. */
  input: AdvanceTaxInput | null;
  noIncome: boolean;
  problems: DraftProblem[];
}

const FIELDS: readonly MoneyField[] = ['contributions', 'paid'];

function problemsOf(quarter: number, draft: QuarterDraft): DraftProblem[] {
  return FIELDS.filter((field) => {
    const value = readAmount(draft[field]);
    return 'error' in value && value.error !== 'required';
  }).map((field) => ({ quarter, field }));
}

function amountOrNull(raw: string): string | null {
  const value = readAmount(raw);
  return 'ok' in value ? value.ok : null;
}

/** A quarter for the request; null when nothing is known about it, so the engine says that it is missing. */
function quarterInput(quarter: number, draft: QuarterDraft): AdvanceTaxQuarterInput | null {
  const paid = amountOrNull(draft.paid);
  const known = draft.incomes.length > 0 || draft.noIncome;
  if (!known) return paid === null ? null : { quarter, paid };
  return {
    quarter,
    incomes: draft.incomes.map((i) => ({
      kind: i.kind,
      amount: i.amount,
      payerWithholds: i.withheld,
      withheld: i.withheld ? i.withheldAmount : null,
      ref: i.id,
    })),
    contributions: amountOrNull(draft.contributions),
    ...(paid === null ? {} : { paid }),
  };
}

/** The request for [quarter] and the ones before it, or what is in its way. Later quarters are never sent. */
export function checkDraft(draft: AdvanceTaxDraft, quarter: number): DraftCheck {
  const upTo = Array.from({ length: quarter }, (_, i) => i + 1);
  const problems = upTo.flatMap((n) => problemsOf(n, quarterOf(draft, n)));
  const noIncome = quarterOf(draft, quarter).incomes.length === 0;
  if (problems.length > 0 || noIncome) return { input: null, noIncome, problems };
  const quarters = upTo.map((n) => quarterInput(n, quarterOf(draft, n))).filter((q) => q !== null);
  return { input: { quarters }, noIncome, problems };
}
