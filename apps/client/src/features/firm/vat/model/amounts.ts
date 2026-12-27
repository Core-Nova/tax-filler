import { formatDecimal } from '../../../../interview/logic';
import type { Amounts } from './types';

/** Amounts are decimal text everywhere; nothing here turns one into a floating-point number. */

/**
 * What a person typed as the decimal text the API takes: "1 234,5" is `1234.50`. Empty is no amount; null is not an
 * amount (letters, more than two decimals, more than twelve digits).
 */
export function parseAmount(typed: string): string | null {
  const text = typed
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace('−', '-')
    .replace(',', '.');
  if (text === '') return '';
  const match = /^(-?)(\d{1,12})(?:\.(\d{0,2}))?$/.exec(text);
  if (!match) return null;
  const whole = (match[2] ?? '').replace(/^0+(?=\d)/, '');
  const value = `${whole}.${(match[3] ?? '').padEnd(2, '0')}`;
  return match[1] === '-' && value !== '0.00' ? `-${value}` : value;
}

/** Whether an amount is absent or zero, for a dash instead of a column of zeros. */
export const isZero = (amount: string | undefined): boolean =>
  amount === undefined || /^-?0*(\.0*)?$/.test(amount);

/** The columns with an amount, without the empty and the zero ones. */
export function filledAmounts(amounts: Amounts): Amounts {
  return Object.fromEntries(Object.entries(amounts).filter(([, amount]) => !isZero(amount)));
}

/** The exact sum of decimal texts, in cents and not as floating point; empty when none of them holds an amount. */
export function sumAmounts(amounts: string[]): string {
  const filled = amounts.filter((amount) => !isZero(amount));
  if (filled.length === 0) return '';
  const cents = filled.reduce((sum, amount) => sum + BigInt(amount.replace('.', '')), 0n);
  const digits = String(cents < 0n ? -cents : cents).padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Grouped, with the decimal sign of the language, for a dense table (the currency is in the heading). */
export const plainAmount = (amount: string | undefined, lang: 'bg' | 'en'): string =>
  amount ? formatDecimal(amount, lang) : '';
