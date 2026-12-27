/**
 * The engine's answer arranged for the result page (TX20): what comes next, the dates by month, the one-off things, the
 * choices and what has passed. No tax rule and no date arithmetic here: every date, moved day and reason is the engine's.
 */
import type { ObligationDate, PersonObligation, PersonObligations } from '@taxfiller/api-types';

/** One line of the timeline: a date and what it is for. `first`: the first line of that obligation, which tells it all. */
export interface TimelineEntry {
  obligation: PersonObligation;
  date: ObligationDate;
  first: boolean;
}

export interface TimelineMonth {
  /** `YYYY-MM` of the effective day. */
  month: string;
  entries: TimelineEntry[];
}

interface ArrangedResult {
  /** The next duty with a date; null when no duty has one. */
  next: TimelineEntry | null;
  /** Duties that come back every month, quarter or year, by month of their effective day. */
  months: TimelineMonth[];
  /** Duties that happen once (a registration, an inheritance), the nearest date first. */
  once: PersonObligation[];
  /** Duties whose dates are all behind us, once or not. */
  passed: PersonObligation[];
  /** Duties with no date known yet. */
  undated: PersonObligation[];
  /** Choices, never duties. */
  optional: PersonObligation[];
}

const byDay = (a: TimelineEntry, b: TimelineEntry) =>
  a.date.effectiveDue.localeCompare(b.date.effectiveDue);

/** The dates that have not passed, nearest first. */
export function comingDates(obligation: PersonObligation): ObligationDate[] {
  return obligation.dates
    .filter((d) => !d.passed)
    .sort((a, b) => a.effectiveDue.localeCompare(b.effectiveDue));
}

export function passedDates(obligation: PersonObligation): ObligationDate[] {
  return obligation.dates.filter((d) => d.passed);
}

function entriesOf(obligation: PersonObligation): TimelineEntry[] {
  return comingDates(obligation).map((date, i) => ({ obligation, date, first: i === 0 }));
}

function byMonth(entries: TimelineEntry[]): TimelineMonth[] {
  const months: TimelineMonth[] = [];
  for (const entry of [...entries].sort(byDay)) {
    const month = entry.date.effectiveDue.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.month === month) last.entries.push(entry);
    else months.push({ month, entries: [entry] });
  }
  return months;
}

const isComing = (o: PersonObligation) => comingDates(o).length > 0;

/** Every obligation lands in exactly one part, so nothing the engine said is lost on the way to the page. */
export function arrangeResult(result: PersonObligations): ArrangedResult {
  const duties = result.obligations.filter((o) => !o.optional);
  const coming = duties.filter(isComing);
  const next = coming
    .flatMap(entriesOf)
    .filter((e) => !e.date.optional)
    .sort(byDay)[0];
  return {
    next: next ?? null,
    months: byMonth(coming.filter((o) => o.recurrence !== 'once').flatMap(entriesOf)),
    once: coming.filter((o) => o.recurrence === 'once'),
    passed: duties.filter((o) => o.dates.length > 0 && !isComing(o)),
    undated: duties.filter((o) => o.dates.length === 0),
    optional: result.obligations.filter((o) => o.optional),
  };
}

/** The engine moved the last day from a weekend or a holiday. */
export function isMoved(date: ObligationDate): boolean {
  return date.due !== date.effectiveDue;
}

/**
 * The yearly return this app can prepare, when the engine says one is required. The engine marks no entry as the yearly
 * return, so it is known by the prefix of its key (`annual_return`, `annual_return_trader`, ...).
 */
const RETURN_KEY = /^annual_return(_|$)/;

export function requiredReturn(result: PersonObligations): PersonObligation | null {
  if (result.annualReturn.status !== 'required') return null;
  return result.obligations.find((o) => RETURN_KEY.test(o.key) && !o.optional) ?? null;
}

export function canStartReturn(obligation: PersonObligation | null): boolean {
  return obligation !== null && obligation.support.level !== 'no';
}
