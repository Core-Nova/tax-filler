import { formatDecimal } from '../../../interview/logic';

/**
 * An amount for display, in the case currency: "1 234,50 €" (EUR) or "1 234,50 лв." (BGN).
 * The text is only regrouped, never parsed to a number.
 */
export function formatMoney(amount: string, currency: string, lang: 'bg' | 'en'): string {
  const unit = currency === 'EUR' ? '€' : currency === 'BGN' ? 'лв.' : currency;
  return `${formatDecimal(amount, lang)} ${unit}`;
}
