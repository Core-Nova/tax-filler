import { isZero, sumAmounts } from '../../accounting/model/amounts';
import type { ComparedRow, PayrollFinding } from './types';

/** `now` less `before`, exact, as decimal text; empty when they are the same. */
export function difference(now: string, before: string): string {
  const negated = before.startsWith('-') ? before.slice(1) : `-${before}`;
  const result = sumAmounts([now, negated]);
  return /^-?0\.00$/.test(result) ? '' : result;
}

/** The words of an amount with a plus in front of an increase, so it is not only a colour; a decrease has its sign. */
export const signed = (amount: string, words: string): string =>
  isZero(amount) || amount.startsWith('-') ? words : `+${words}`;

export type RowState = 'new' | 'left' | 'both';

export function stateOf(row: ComparedRow): RowState {
  if (row.before === null) return 'new';
  return row.now === null ? 'left' : 'both';
}

/** The finding of the engine about a large change of the gross; the limit is its rule pack's, not ours. */
const LARGE_CHANGE = 'P11';

export const largeChanges = (findings: PayrollFinding[]): Set<string> =>
  new Set(findings.flatMap((f) => (f.code === LARGE_CHANGE && f.ref ? [f.ref] : [])));
