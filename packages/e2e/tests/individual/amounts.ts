import { type Currency, printed } from '../journey';

/**
 * AF63: what the rule pack computes for the employee of the journey, worked out here from the pack's parameters
 * (services/tax-engine/src/main/resources/rulepacks/BG/<year>/parameters.yaml) so the screens are checked against the
 * arithmetic and not against themselves: the base is the employer certificate's income less the child relief
 * (`relief.children.one`), the tax is `rate.annual` (10 percent) of the base rounded half up to the cent
 * (`Money.round`), and the result is that tax less what the employer withheld. Integer cents, no floating point.
 *
 * The figures per year are copied from the packs; a year without a row here fails loudly, so a new pack year is read
 * and added by a person.
 */
const PACKS: Record<number, { currency: Currency; childRelief: bigint }> = {
  2025: { currency: 'BGN', childRelief: 600_000n }, // relief.children.one 6000 BGN
  2026: { currency: 'EUR', childRelief: 306_775n }, // relief.children.one 3067.75 EUR
};

export interface ExpectedResult {
  currency: Currency;
  /** The tax due on the base, decimal string. */
  due: string;
  kind: 'pay' | 'refund';
  /** What she pays or gets back, decimal string, never negative. */
  amount: string;
  /** The amount as the screen prints it. */
  printedAmount: string;
}

const cents = (decimal: string): bigint => {
  const [whole = '0', fraction = ''] = decimal.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
};

const decimal = (value: bigint): string => {
  const abs = value < 0n ? -value : value;
  return `${(abs / 100n).toString()}.${(abs % 100n).toString().padStart(2, '0')}`;
};

/** The expected result of a year's return: income and tax withheld as decimal strings, with or without one child. */
export function expectedResult(
  year: number,
  amounts: { income: string; withheld: string; child: boolean },
): ExpectedResult {
  const pack = PACKS[year];
  if (!pack)
    throw new Error(`no pack figures for ${String(year)}: read its parameters.yaml and add them`);
  const base = cents(amounts.income) - (amounts.child ? pack.childRelief : 0n);
  const due = (base + 5n) / 10n; // 10 percent of a cent amount, half up
  const result = due - cents(amounts.withheld);
  const amount = decimal(result);
  return {
    currency: pack.currency,
    due: decimal(due),
    kind: result > 0n ? 'pay' : 'refund',
    amount,
    printedAmount: printed(amount, pack.currency),
  };
}
