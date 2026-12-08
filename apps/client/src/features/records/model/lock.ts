import type { LockReason, RecordLock } from '@taxfiller/api-types';

const REASONS: LockReason[] = [
  'invoice_issued',
  'proposal_sent',
  'proposal_signed',
  'job_filed',
  'mail_sent',
  'timesheet_submitted',
  'client_former',
  'file_booked',
];

/** Copy key explaining why the record cannot change; a generic line for a reason this build does not know. */
export function lockText(lock: NonNullable<RecordLock>): string {
  return REASONS.includes(lock.reason) ? `record.lock.${lock.reason}` : 'record.lock.unknown';
}
