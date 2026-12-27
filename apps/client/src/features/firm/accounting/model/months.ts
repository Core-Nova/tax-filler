/** `YYYY-MM`, the key of a month of VAT or payroll. */
export const isMonth = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** The month `by` months after (or before) a month. */
export function shiftMonth(month: string, by: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  const index = year * 12 + (number - 1) + by;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The month whose return is due next: the one before the month of `today` (`YYYY-MM-DD`). */
export const monthToFile = (today: string): string => shiftMonth(today.slice(0, 7), -1);

/** `11.2026`: how accountants write a tax period. */
export const monthLabel = (month: string): string => `${month.slice(5, 7)}.${month.slice(0, 4)}`;

/** A month typed as `11.2026`, `1/2027` or `11-2026`; null when it is none. */
export function parseMonth(typed: string): string | null {
  const [number = '', year = ''] = typed.trim().split(/[./-]/);
  const month = `${year}-${number.padStart(2, '0')}`;
  return isMonth(month) ? month : null;
}

export const yearOfMonth = (month: string): string => month.slice(0, 4);

/** The first day after which the month is late, or false without a due date: a filed month is never late. */
export function isLate(
  due: { date: string } | null,
  status: string | null | undefined,
  today: string,
): boolean {
  return due !== null && status !== 'filed' && today > due.date;
}
