import { ApiError } from '../../../api/http';

export type AccountantStatus = 'pending' | 'verified' | 'rejected' | 'suspended';
export type AccountantDecision = 'approve' | 'reject' | 'suspend';

/** A profile in the verification queue (BFF `AdminAccountant`). */
export interface AdminAccountant {
  userId: string;
  email: string;
  displayName: string;
  registrationNumber: string | null;
  status: AccountantStatus;
  submittedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
}

export const STATUSES: readonly AccountantStatus[] = [
  'pending',
  'verified',
  'rejected',
  'suspended',
];

export const STATUS_LABELS: Record<AccountantStatus, string> = {
  pending: 'Waiting',
  verified: 'Verified',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

/** Reasons staff may give on a reject or a suspend: a closed list, never free text about the person. */
export const REASONS: readonly { code: string; label: string }[] = [
  { code: 'registration_not_found', label: 'Registration number not found in the register' },
  { code: 'identity_mismatch', label: 'Name does not match the register' },
  { code: 'not_an_accountant', label: 'Not a practising accountant' },
  { code: 'incomplete', label: 'Request incomplete' },
  { code: 'misconduct', label: 'Misconduct reported' },
  { code: 'requested_by_user', label: 'Asked for by the person' },
  { code: 'other', label: 'Other' },
];

const REASON_LABELS: Record<string, string> = {
  ...Object.fromEntries(REASONS.map((r) => [r.code, r.label])),
  migrated: 'Held the role before verification existed',
  documents_ok: 'Checked and approved',
  role_removed: 'Role removed on the Users page',
};

export function reasonText(code: string | null): string {
  if (!code) return '';
  return REASON_LABELS[code] ?? code;
}

/** What a staff member may do with a profile in this status (the BFF and identity check again). */
export function decisionsFor(status: AccountantStatus): AccountantDecision[] {
  if (status === 'pending') return ['approve', 'reject'];
  if (status === 'verified') return ['suspend'];
  if (status === 'suspended') return ['approve'];
  return [];
}

export const DECISION_LABELS: Record<AccountantDecision, string> = {
  approve: 'Approve',
  reject: 'Reject',
  suspend: 'Suspend',
};

export function needsReason(decision: AccountantDecision): boolean {
  return decision !== 'approve';
}

const PROBLEMS: Record<string, string> = {
  transition_not_allowed: 'Someone else decided on this request already. Reload the list.',
  cannot_decide_own_profile: 'You cannot decide on your own request.',
  accountant_profile_not_found: 'This request no longer exists.',
  user_not_found: 'This account no longer exists.',
  reason_required: 'Choose a reason.',
  staff_role_required: 'Your role may not do this.',
  second_factor_required: 'Sign in again with your authenticator code to do this.',
};

/** Plain-words text for a failed call, from the stable problem code. */
export function accountantProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    const known = PROBLEMS[error.code];
    if (known) return known;
    if (error.status === 403) return 'Your role may not do this.';
    return `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}

export function formatDate(iso: string): string {
  return iso.slice(0, 10);
}
