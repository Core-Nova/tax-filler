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

/** AF04: the filters audit-service answers over the whole log (`GET /api/firm/v1/access-log`). */
export interface AccessLogFilters {
  actorId?: string;
  permission?: string;
  result?: 'allow' | 'deny';
  /** Decided at or after this instant (the start of the firm's day). */
  from?: string;
  /** Decided before this instant (the start of the day after). */
  to?: string;
}

const SOFIA = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Sofia',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function partOf(parts: Intl.DateTimeFormatPart[], type: string): number {
  return Number(parts.find((p) => p.type === type)?.value ?? 0);
}

/** How far Europe/Sofia's clock is ahead of UTC at a moment, in milliseconds. */
function sofiaOffset(at: number): number {
  const parts = SOFIA.formatToParts(new Date(at));
  const local = Date.UTC(
    partOf(parts, 'year'),
    partOf(parts, 'month') - 1,
    partOf(parts, 'day'),
    partOf(parts, 'hour'),
    partOf(parts, 'minute'),
  );
  return local - Math.floor(at / 60_000) * 60_000;
}

/** The instant the firm's day `yyyy-mm-dd` (Europe/Sofia) starts, as ISO-8601 UTC. */
export function firmDayStart(day: string): string {
  const midnightUtc = Date.parse(`${day}T00:00:00Z`);
  return new Date(midnightUtc - sofiaOffset(midnightUtc)).toISOString();
}

function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * AF04: the filters the service applies, so they reach back past the loaded page; undefined when none is set. A
 * half-typed date is left out, and a range given backwards is not sent (the screen then shows nothing).
 */
export function serverFilters(filter: AccessFilter): AccessLogFilters | undefined {
  const out: AccessLogFilters = {};
  if (filter.member) out.actorId = filter.member;
  if (filter.action) out.permission = filter.action;
  if (filter.result) out.result = filter.result === 'allowed' ? 'allow' : 'deny';
  const from = isDay(filter.from) ? filter.from : '';
  const to = isDay(filter.to) ? filter.to : '';
  if (!(from && to && from > to)) {
    if (from) out.from = firmDayStart(from);
    if (to) out.to = firmDayStart(nextDay(to));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
