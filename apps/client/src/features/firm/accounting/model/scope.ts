/**
 * Which accounting workspace a shared part is used in. Its texts are `firm.<scope>.*` and its test ids `<scope>-*`, so the
 * same card speaks of a VAT month in one place, of a payroll month, a company's tax year or the books in another.
 */
export type Scope = 'vat' | 'payroll' | 'corp' | 'books';

/** A text of the rule pack in both languages. */
export interface BgEn {
  bg: string;
  en: string;
}
