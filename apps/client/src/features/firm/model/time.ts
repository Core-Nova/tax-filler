import type { RecordEnvelope, TimeEntryData, TimesheetData } from '@taxfiller/api-types';
import { addDays, isoWeekOf, mondayOf } from '../../../i18n/dates';

const KNOWN_STATUSES = ['open', 'submitted', 'approved'];

/**
 * The words for the status of a time entry or a week: a translated label for each known status key, otherwise the label
 * the server sent when it is more than the key itself, otherwise a neutral word. The raw key is never shown.
 */
export function timeStatusText(
  status: { key: string; label?: string },
  copyOf: (key: string) => string,
): string {
  if (KNOWN_STATUSES.includes(status.key)) return copyOf(`firm.time.status.${status.key}`);
  if (status.label && status.label !== status.key) return status.label;
  return copyOf('firm.time.status.unknown');
}

/** The seven days of the ISO week that holds `day`, Monday first. */
export function weekDays(day: string): string[] {
  const monday = mondayOf(day);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** The week before or after (`delta` -1 or 1) the week that holds `day`, as a day in it. */
export function shiftWeek(day: string, delta: number): string {
  return addDays(mondayOf(day), delta * 7);
}

export { isoWeekOf };

/**
 * Minutes from what a person types: `1:30`, `1,5` and `1.5` are hours, `90m` is minutes. 0 when it is no duration
 * or more than a day (the service takes 1 to 1440).
 */
export function minutesOf(text: string): number {
  const value = text.trim().toLowerCase();
  let minutes = 0;
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  const mins = /^(\d{1,4})\s*m$/.exec(value);
  if (clock) minutes = Number(clock[1]) * 60 + Number(clock[2]);
  else if (mins) minutes = Number(mins[1]);
  else if (/^\d{1,2}([.,]\d{1,2})?$/.test(value))
    minutes = Math.round(Number(value.replace(',', '.')) * 60);
  return minutes >= 1 && minutes <= 1440 ? minutes : 0;
}

/** `1:30` for 90 minutes. */
export function hoursText(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

export interface EntryRow {
  id: string;
  version: number;
  date: string;
  minutes: number;
  billable: boolean;
  note: string;
  statusKey: string;
  /** Submitted and approved entries are locked with their week. */
  locked: boolean;
  record: RecordEnvelope;
}

export function entryRow(record: RecordEnvelope): EntryRow {
  const d = record.data as Partial<TimeEntryData>;
  return {
    id: record.id,
    version: record.version,
    date: d.date ?? '',
    minutes: d.minutes ?? 0,
    billable: d.billable !== false,
    note: d.note ?? '',
    statusKey: record.status.key,
    locked: record.status.key !== 'open' || record.lock !== null,
    record,
  };
}

/** Entries of the week in date order, with the total and the billable part in minutes. */
export function weekSummary(rows: EntryRow[]) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const total = rows.reduce((sum, r) => sum + r.minutes, 0);
  const billable = rows.filter((r) => r.billable).reduce((sum, r) => sum + r.minutes, 0);
  return { rows: sorted, total, billable };
}

/** Minutes per day of the week, Monday first. */
export function perDay(rows: EntryRow[], days: string[]): number[] {
  return days.map((day) =>
    rows.filter((r) => r.date === day).reduce((sum, r) => sum + r.minutes, 0),
  );
}

export interface EntryForm {
  date: string;
  duration: string;
  billable: boolean;
  note: string;
}

export function entryProblem(form: EntryForm): 'date' | 'duration' | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return 'date';
  return minutesOf(form.duration) === 0 ? 'duration' : null;
}

export function entryBody(form: EntryForm, memberId: string) {
  return {
    memberId,
    date: form.date,
    minutes: minutesOf(form.duration),
    billable: form.billable,
    ...(form.note.trim() ? { note: form.note.trim().slice(0, 200) } : {}),
  };
}

export interface SheetView {
  record: RecordEnvelope;
  statusKey: string;
  submittedAt: string | undefined;
  total: number;
  billable: number;
  canSubmit: boolean;
  canApprove: boolean;
}

/** The week's sheet: submitted by the member (open to submitted), approved by an approver (submitted to approved). */
export function sheetView(record: RecordEnvelope, mine: boolean, mayApprove: boolean): SheetView {
  const d = record.data as Partial<TimesheetData>;
  const key = record.status.key;
  return {
    record,
    statusKey: key,
    submittedAt: d.submittedAt,
    total: d.totalMinutes ?? 0,
    billable: d.billableMinutes ?? 0,
    canSubmit: mine && key === 'open',
    canApprove: mayApprove && !mine && key === 'submitted',
  };
}

export function timeProblemKey(p: { status: number; code?: string | undefined }): string {
  if (p.code === 'timesheet_submitted' || p.code === 'record_locked') return 'firm.time.locked';
  if (p.status === 409 || p.status === 428) return 'firm.eng.conflict';
  if (p.status === 403) return 'firm.guard.forbidden';
  return p.status === 400 || p.status === 422 ? 'firm.eng.invalid' : 'firm.guard.failed';
}
