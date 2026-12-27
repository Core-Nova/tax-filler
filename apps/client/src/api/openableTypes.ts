import type { RecordType } from '@taxfiller/api-types';

/** The record types the phone opens on its own screen (the ones its lists and the planner link to). */
export const OPENABLE: RecordType[] = [
  'clients',
  'entities',
  'contacts',
  'jobs',
  'requests',
  'invoices',
  'triage-items',
  'deadlines',
  'meetings',
  'absences',
  'members',
  'services',
  'engagements',
  'proposals',
  'poas',
  'keps',
  'files',
  'aml-files',
  'intake-forms',
  'leads',
  'extra-work',
  'time-entries',
  'nra-letters',
  'templates',
  'registrations',
];

/** The route parameter as a record type, or undefined when the phone has no screen for it. */
export function openableType(value: string | undefined): RecordType | undefined {
  return OPENABLE.find((type) => type === value);
}
