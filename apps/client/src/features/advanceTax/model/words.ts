/** How quarters, dates and findings are put into words. Pure functions. */
import type {
  AdvanceTaxCell,
  AdvanceTaxResult,
  RuleDueDate,
  RuleFinding,
} from '@taxfiller/api-types';
import { formatDate, weekdayName } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { formatDecimal, localText } from '../../../interview/logic';

/** The key of the advance tax among the obligations of a rule pack. */
export const ADVANCE_TAX_OBLIGATION = 'advance_tax';

const QUARTER = /^(\d{4})-Q([1-4])$/;

/** The quarter of a period such as `2026-Q1`; undefined for another period. */
export function quarterOfPeriod(period: string | null | undefined): number | undefined {
  const found = QUARTER.exec(period ?? '');
  return found ? Number(found[2]) : undefined;
}

/** Text for a key with its `{name}` values (`useCopy`). */
export type CopyOf = (key: string, values?: Record<string, string>) => string;

const dayWords = (day: string, lang: Language) => ({
  date: formatDate(day, lang),
  weekday: weekdayName(day, lang),
});

/** "до 30.04.2026 (четвъртък)": the day that counts. */
export function dueWords(due: RuleDueDate, lang: Language, copyOf: CopyOf): string {
  return copyOf('advanceTax.until', dayWords(due.effectiveDue ?? due.due, lang));
}

/** Says that the day in the law was not a working day; null when the date did not move. */
export function movedWords(due: RuleDueDate, lang: Language, copyOf: CopyOf): string | null {
  if (!due.effectiveDue || due.effectiveDue === due.due) return null;
  return copyOf('advanceTax.moved', dayWords(due.due, lang));
}

/** "Първо тримесечие на 2026 г." */
export const quarterName = (quarter: number, year: number, copyOf: CopyOf): string =>
  copyOf(`advanceTax.q${String(quarter)}.name`, { year: String(year) });

export const percentWords = (percent: string, lang: Language): string =>
  `${formatDecimal(percent, lang)}%`;

/** What a finding is about: the income it names, or the quarter; empty when it is about neither. */
export function findingSubject(
  finding: RuleFinding,
  result: AdvanceTaxResult,
  lang: Language,
  copyOf: CopyOf,
): string {
  const quarter = QUARTER.exec(finding.ref ?? '');
  if (quarter) return quarterName(Number(quarter[2]), Number(quarter[1]), copyOf);
  const line = result.quarters.flatMap((q) => q.lines).find((l) => l.ref && l.ref === finding.ref);
  return line ? localText(line.name, lang) : '';
}

/** Zero in any number of decimals: `0`, `0.00`. */
export const isZero = (amount: string): boolean => !/[1-9]/.test(amount);

/** An amount that is taken away; zero keeps no sign. */
export const minus = (amount: string): string => (isZero(amount) ? amount : `-${amount}`);

/** Whether a cell of the form holds an amount; the others hold a mark such as "X". */
export const isAmount = (value: string): boolean => /^\d+(\.\d+)?$/.test(value);

/** "Част IV, колона 4": where on the form; the row is left out while the pack does not know it. */
export function cellPlace(cell: AdvanceTaxCell, copyOf: CopyOf): string {
  return [
    copyOf('advanceTax.form.part', { part: cell.part }),
    cell.row ? copyOf('advanceTax.form.row', { row: cell.row }) : '',
    cell.column ? copyOf('advanceTax.form.column', { column: cell.column }) : '',
  ]
    .filter((part) => part !== '')
    .join(', ');
}
