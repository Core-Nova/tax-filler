import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

/** `GET /api/admin/audit` (contracts/openapi/bff.yaml, X18): what staff did. Codes and opaque ids only. */
export type AuditPage = components['schemas']['AdminAuditPage'];
export type AuditEntry = components['schemas']['AdminAuditEntry'];

export interface AuditFilter {
  staffId: string;
  permission: string;
}

export const NO_FILTER: AuditFilter = { staffId: '', permission: '' };

const PERMISSION_PATTERN = /^[a-zA-Z.]*$/;
const MAX_FILTER = 100;

/** Why a filter is not sent (the BFF refuses the same); undefined when it is fine. */
export function filterProblem(filter: AuditFilter): string | undefined {
  if (!PERMISSION_PATTERN.test(filter.permission)) {
    return 'A permission is letters and dots, like admin.flags.write.';
  }
  if (filter.staffId.length > MAX_FILTER || filter.permission.length > MAX_FILTER) {
    return 'A filter is at most 100 characters.';
  }
  return undefined;
}

/** `2026-12-01 10:00:05 UTC` from the service's ISO time; the raw text when it is not a date. */
export function formatTime(value: string): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return `${new Date(time).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

const PROBLEMS: Record<string, string> = {
  staff_role_required: 'Only the ADMIN role may read the audit trail.',
  second_factor_required: 'Sign in again with a second factor to read the audit trail.',
  validation_failed: 'The filter is not valid.',
  invalid_cursor: 'That page is no longer valid. Search again.',
  audit_unavailable:
    'Your read could not be recorded just now, so nothing is shown. Try again shortly.',
  upstream_unavailable: 'The audit service is not reachable.',
};

export function auditProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    return PROBLEMS[error.code] ?? `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}
