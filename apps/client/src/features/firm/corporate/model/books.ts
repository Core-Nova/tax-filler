import { isZero, sumAmounts } from '../../accounting/model/amounts';
import type { YearFigures } from '../../books/model/types';
import { type Draft, draftOf } from './drafts';
import type { CorporateSection } from './year';

/** What the books of the company say about a tax year, as the figures form takes it. */
export interface BooksOfYear {
  currency: string;
  income: string;
  /** Without the company tax itself: the result before tax is what the return starts from. */
  expenses: string;
  /** Expenses an account is marked for, with the section that asks about them. */
  marked: { tag: string; amount: string; section: CorporateSection }[];
}

/** Where a marked expense is entered. Depreciation has its own table, and the company tax is already taken out. */
const SECTION_OF: Partial<Record<string, CorporateSection>> = {
  representative: 'expenses',
  social_in_kind: 'expenses',
  private_use: 'expenses',
  donation: 'figures',
  fine: 'adjustments',
  undocumented: 'adjustments',
  related_party: 'adjustments',
};

/** The same amount with the other sign. */
const negated = (amount: string): string =>
  amount.startsWith('-') ? amount.slice(1) : `-${amount}`;

/** The figures of a year from the books, or null while nothing is posted in it. */
export function booksOfYear(figures: YearFigures): BooksOfYear | null {
  if (isZero(figures.income) && isZero(figures.expense)) return null;
  const tax = figures.tags.find((t) => t.tag === 'income_tax')?.amount ?? '0.00';
  return {
    currency: figures.currency,
    income: figures.income,
    expenses: sumAmounts([figures.expense, negated(tax)]) || '0.00',
    marked: figures.tags.flatMap(({ tag, amount }) => {
      const section = SECTION_OF[tag];
      return section && !isZero(amount) ? [{ tag, amount, section }] : [];
    }),
  };
}

const FIELDS = [
  { name: 'income', kind: 'amount', required: true },
  { name: 'expenses', kind: 'amount', required: true },
] as const;

/** The two fields of the statements as a person would type them. */
export const statementsFrom = (books: BooksOfYear, lang: 'bg' | 'en'): Draft =>
  draftOf(FIELDS, books, lang);
