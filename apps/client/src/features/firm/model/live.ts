import type { RecordType } from '@taxfiller/api-types';

/** One event of the stream: what changed (`job.changed`) and the record id; never content. */
export interface LiveEvent {
  type: string;
  id: string;
}

/** Sent to every listener after the stream was lost and found again: events in between may be missing. */
export const RESYNC: LiveEvent = { type: 'resync', id: '' };

/** The poll interval where there is no stream (phone). */
export const POLL_MS = 30_000;

/** Waits before the stream is opened again after it ended for good: 1 s, doubling, at most 30 s. */
export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** Math.max(attempt, 0), 30_000);
}

/** True when the event is a resync or one of `types` (`job.changed` for `job`). */
export function matches(event: LiveEvent, types: readonly string[]): boolean {
  if (event.type === RESYNC.type) return true;
  return types.some((type) => event.type === `${type}.changed`);
}

const RECORD_EVENT: Partial<Record<RecordType, string>> = {
  clients: 'client',
  entities: 'client',
  jobs: 'job',
  requests: 'request',
  approvals: 'approval',
  meetings: 'meeting',
  deadlines: 'deadline',
  'time-entries': 'time-entry',
  timesheets: 'timesheet',
  engagements: 'engagement',
  proposals: 'proposal',
  poas: 'poa',
  keps: 'kep',
  'triage-items': 'triage-item',
  messages: 'message',
  'aml-files': 'aml-file',
  invoices: 'invoice',
  members: 'member',
  absences: 'absence',
};

/** The event type that tells a record of this type changed, when the stream has one. */
export function eventTypeOf(type: RecordType): string | undefined {
  return RECORD_EVENT[type];
}

/** True when the event is about this very record (or a resync). */
export function isAbout(event: LiveEvent, type: RecordType, id: string): boolean {
  if (event.type === RESYNC.type) return true;
  const wanted = eventTypeOf(type);
  return wanted !== undefined && event.type === `${wanted}.changed` && event.id === id;
}
