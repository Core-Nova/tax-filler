import type { Absence, PayrollLayout } from './types';

export interface MonthDay {
  day: string;
  number: number;
  /** A weekend or a day off of the rule pack's calendar. */
  off: boolean;
}

/** The days of a month. Without the calendar of the year only the weekends are known as days off. */
export function daysOf(month: string, daysOff: PayrollLayout['daysOff']): MonthDay[] {
  const [year = 0, number = 1] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const off = new Set(daysOff.map((d) => d.date));
  return Array.from({ length: count }, (_, i) => {
    const at = new Date(Date.UTC(year, number - 1, i + 1));
    const day = at.toISOString().slice(0, 10);
    const weekend = at.getUTCDay() === 0 || at.getUTCDay() === 6;
    return { day, number: i + 1, off: weekend || off.has(day) };
  });
}

/** The absence that covers a day of a contract, if any; absences of one contract never overlap. */
export const absenceOn = (absences: Absence[], contractId: string, day: string) =>
  absences.find(({ data }) => data.contractId === contractId && data.from <= day && data.to >= day);
