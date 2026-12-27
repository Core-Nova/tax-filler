import { currencyLabel, formatDecimal } from '../interview/logic';
import type { Language } from './messages';

const NBSP = '\u00a0';

/** An amount in the person's language, "1 234,50 €": the digits, a minus and the currency sign stay on one line. */
export function moneyWords(amount: string, currency: string, lang: Language): string {
  return `${formatDecimal(amount, lang)} ${currencyLabel(currency)}`.replaceAll(' ', NBSP);
}
