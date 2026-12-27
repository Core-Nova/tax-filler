import { isZero, parseAmount, sumAmounts } from '../../accounting/model/amounts';
import type { MatchItem, Suggestion } from './types';

export const suggestionKey = ({ item }: Suggestion): string =>
  `${item.entryId}:${String(item.lineNo)}`;

export type MatchProblem = 'none' | 'amount' | 'more';

const cents = (amount: string): bigint => BigInt((amount || '0.00').replace('.', ''));

/**
 * What a person chose to settle with a movement: the ticked documents with the typed amounts. Refused before it is sent
 * when nothing is ticked, an amount is not one, or together they are more than what is left of the movement.
 */
export function chosenItems(
  suggestions: Suggestion[],
  typed: Record<string, string>,
  left: string,
): { items: MatchItem[]; problem: MatchProblem | null } {
  const chosen = suggestions.filter((s) => typed[suggestionKey(s)] !== undefined);
  if (chosen.length === 0) return { items: [], problem: 'none' };
  const items = chosen.map((suggestion) => ({
    entryId: suggestion.item.entryId,
    lineNo: suggestion.item.lineNo,
    amount: parseAmount(typed[suggestionKey(suggestion)] ?? '') ?? '',
  }));
  if (items.some(({ amount }) => isZero(amount) || amount.startsWith('-'))) {
    return { items: [], problem: 'amount' };
  }
  const sum = sumAmounts(items.map(({ amount }) => amount));
  return cents(sum) > cents(left) ? { items: [], problem: 'more' } : { items, problem: null };
}
