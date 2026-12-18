import type { AccessRow } from './settings';

/** The filters of the firm access log. Empty means "any"; dates are `yyyy-mm-dd` in the firm's day (Europe/Sofia). */
export interface AccessFilter {
  /** A member's account id (the `actorId` of a colleague's entries). */
  member: string;
  /** A permission key (`job.read`). */
  action: string;
  result: '' | 'allowed' | 'denied';
  from: string;
  to: string;
}

export const NO_ACCESS_FILTER: AccessFilter = {
  member: '',
  action: '',
  result: '',
  from: '',
  to: '',
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether the text is a real calendar day, so a half-typed date never filters the list. */
export function isDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
}

/** The firm's calendar day (`yyyy-mm-dd`, Europe/Sofia) of a moment. */
export function firmDay(moment: string): string {
  const at = new Date(moment);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Sofia', dateStyle: 'short' }).format(
    at,
  );
}

/** The rows that pass every filter that is set; an invalid date is ignored, a range given backwards shows nothing. */
export function filterAccessRows(rows: AccessRow[], filter: AccessFilter): AccessRow[] {
  return rows.filter((row) => {
    if (filter.member && !(row.who === 'member' && row.actorId === filter.member)) return false;
    if (filter.action && row.permission !== filter.action) return false;
    if (filter.result && row.allowed !== (filter.result === 'allowed')) return false;
    const day = firmDay(row.time);
    if (isDay(filter.from) && day < filter.from) return false;
    if (isDay(filter.to) && day > filter.to) return false;
    return true;
  });
}

/** The colleagues who appear in the rows (their account ids, first seen first). */
export function memberIdsIn(rows: AccessRow[]): string[] {
  return [...new Set(rows.filter((r) => r.who === 'member').map((r) => r.actorId))];
}

/** The permission keys that appear in the rows, sorted. */
export function actionsIn(rows: AccessRow[]): string[] {
  return [...new Set(rows.map((r) => r.permission))].sort();
}

export function isFiltered(filter: AccessFilter): boolean {
  return Object.values(filter).some((v) => v !== '');
}
