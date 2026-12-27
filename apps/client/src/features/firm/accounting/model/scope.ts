/**
 * Which accounting workspace a shared part is used in. Its texts are `firm.<scope>.*` and its test ids `<scope>-*`, so the
 * same card speaks of a VAT month in one place and of a payroll month in the other.
 */
export type Scope = 'vat' | 'payroll';

/** A text of the rule pack in both languages. */
export interface BgEn {
  bg: string;
  en: string;
}
