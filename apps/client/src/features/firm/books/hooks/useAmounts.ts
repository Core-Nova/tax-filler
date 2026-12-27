import { useMemo } from 'react';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { formatMoney } from '../../../finish';
import { isZero, plainAmount } from '../../accounting/model/amounts';

interface Amounts {
  /** An amount without a currency. */
  plain: (amount: string) => string;
  /** The same, and nothing at all for zero, as the columns of a ledger are read. */
  blank: (amount: string) => string;
  money: (amount: string, currency: string) => string;
  /** How many wait; a number nobody could read is said and never shown as zero. */
  count: (n: number | null) => string;
}

/** Amounts and numbers of the books in the language of the screen. */
export function useAmounts(): Amounts {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return useMemo(
    () => ({
      plain: (amount) => plainAmount(amount, lang),
      blank: (amount) => (isZero(amount) ? '' : plainAmount(amount, lang)),
      money: (amount, currency) => formatMoney(amount, currency, lang),
      count: (n) => (n === null ? copyOf('firm.books.unknown') : String(n)),
    }),
    [copyOf, lang],
  );
}
