import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

/** `GET /api/admin/firm-erasures` (bff.yaml, V48): ids, codes, counts and times only. */
export type Deletion = components['schemas']['FirmErasure'];
export type DeletionService = components['schemas']['FirmErasureService'];
export type DeletionStatus = components['schemas']['FirmErasureStatus'];

export const STATUSES: readonly DeletionStatus[] = [
  'started',
  'waiting',
  'requested',
  'completed',
  'cancelled',
  'expired',
];

export const STATUS_WORDS: Record<DeletionStatus, string> = {
  requested: 'Waiting for a second partner',
  waiting: 'Waiting time',
  started: 'Under way',
  completed: 'Done',
  cancelled: 'Cancelled',
  expired: 'Lapsed',
};

export const STATE_WORDS: Record<DeletionService['state'], string> = {
  missing: 'No answer',
  clear: 'Nothing against it',
  blocked: 'Blocked',
  confirmed: 'Done',
};

const REASON_WORDS: Record<DeletionService['reasons'][number], string> = {
  retention_running: 'records still to be kept',
  client_active: 'the client is not marked as former',
  client_unknown: 'no such client group',
  legal_hold: 'legal hold',
  aml_retention_running: 'anti-money-laundering period running',
  refund_owed: 'a refund is not settled',
  payment_in_progress: 'a payment has no result',
};

const KEPT_WORDS: Record<DeletionService['kept'][number]['reason'], string> = {
  access_log: 'access log',
  contract_evidence: 'accepted contract documents',
  platform_invoices: 'platform invoices',
  aml_retention: 'sealed anti-money-laundering files',
};

/** Rows deleted by one service, over all its tables. */
export function deletedRows(service: DeletionService): number {
  return Object.values(service.deleted).reduce((sum, count) => sum + count, 0);
}

export function reasonsOf(service: DeletionService): string {
  return service.reasons.map((reason) => REASON_WORDS[reason]).join(', ');
}

function keptLine(kept: DeletionService['kept'][number]): string {
  const until = kept.until ? ` until ${kept.until}` : '';
  return `${KEPT_WORDS[kept.reason]}: ${String(kept.count)}${until}`;
}

export function keptOf(service: DeletionService): string {
  return service.kept.map(keptLine).join('; ');
}

/** `2026-12-01T10:00:05.123Z` as `2026-12-01 10:00 UTC`; a dash when there is no time. */
export function timeOf(value: string | null): string {
  return value ? `${value.slice(0, 16).replace('T', ' ')} UTC` : '–';
}

export function deletionProblemText(error: unknown): string {
  if (error instanceof ApiError && error.code === 'audit_unavailable') {
    return 'The read could not be recorded, so nothing is shown. Try again shortly.';
  }
  if (error instanceof ApiError && error.status === 403) return 'Your role cannot read this.';
  return 'The deletions could not be loaded.';
}
