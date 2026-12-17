import type { components } from '@taxfiller/api-types';
import { ApiError } from '../../../api/http';

export type BreakGlassSession = components['schemas']['BreakGlassSession'];
export type BreakGlassOpen = components['schemas']['BreakGlassOpen'];
export type BreakGlassAnswers = components['schemas']['BreakGlassAnswers'];
export type BreakGlassRequest = components['schemas']['BreakGlassRequestBody'];
export type BreakGlassReason = BreakGlassRequest['reason'];

/** One case as filing-service lists it; only what the read-only view shows. */
export interface CaseSummary {
  id: string;
  taxYear?: number;
  status?: string;
  currency?: string;
}

/** One entry of the case's documents list (never field values). */
export interface CaseDocumentEntry {
  documentId: string;
  docType?: string;
  source?: string;
  status?: string;
  at?: string;
}

/** Why support needs the data: identity's closed list, so nothing personal is typed. */
export const REASONS: readonly { code: BreakGlassReason; label: string }[] = [
  { code: 'user_request', label: 'The user asked for help' },
  { code: 'incident', label: 'Incident investigation' },
  { code: 'data_correction', label: 'Data correction' },
  { code: 'legal_request', label: 'Legal request' },
];

export function reasonLabel(code: string): string {
  return REASONS.find((r) => r.code === code)?.label ?? code;
}

/** identity's windows (PV13): a request lapses 24 hours after filing, an approval 4 hours after the decision. */
const APPROVAL_HOURS = 24;
const OPEN_HOURS = 4;
const HOUR = 3_600_000;

export type DisplayStatus =
  'pending' | 'approved' | 'rejected' | 'opened' | 'ended' | 'expired' | 'lapsed';

export const STATUS_LABELS: Record<DisplayStatus, string> = {
  pending: 'Waiting for approval',
  approved: 'Approved, not opened',
  rejected: 'Rejected',
  opened: 'Open',
  ended: 'Ended early',
  expired: 'Expired',
  lapsed: 'Lapsed',
};

/** The status in words, with the time windows applied (identity stores only the last change). */
function at(iso: string | null | undefined): number {
  return iso ? Date.parse(iso) : NaN;
}

export function displayStatus(session: BreakGlassSession, now: number): DisplayStatus {
  if (session.status === 'pending' && at(session.createdAt) + APPROVAL_HOURS * HOUR <= now) {
    return 'lapsed';
  }
  if (session.status === 'approved' && at(session.decidedAt) + OPEN_HOURS * HOUR <= now) {
    return 'lapsed';
  }
  if (session.status === 'opened' && at(session.expiresAt) <= now) return 'expired';
  return session.status;
}

export function canOpen(session: BreakGlassSession, now: number): boolean {
  return displayStatus(session, now) === 'approved';
}

/** "12 min left" for the banner; "less than a minute left" at the end, "expired" after. */
export function timeLeft(expiresAt: string, now: number): string {
  const ms = Date.parse(expiresAt) - now;
  if (ms <= 0) return 'expired';
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? 'less than a minute left' : `${minutes} min left`;
}

/** The ticket reference identity accepts: letters, digits and `._#-`, at most 64. */
export function validTicket(ticket: string): boolean {
  return /^[A-Za-z0-9._#-]{1,64}$/.test(ticket);
}

export function validUserId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export function formatDateTime(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 16).replace('T', ' ') : '–';
}

const PROBLEMS: Record<string, string> = {
  self_target_not_allowed: 'You cannot ask for access to your own account.',
  staff_target_not_allowed: 'Emergency access is not possible on a staff account.',
  user_not_found: 'No account has this id.',
  second_admin_required: 'Another admin must approve this request.',
  break_glass_not_pending: 'Someone decided on this request already. Reload the list.',
  break_glass_not_approved: 'This request is not approved, or it was opened already.',
  break_glass_lapsed: 'This request lapsed. File a new one.',
  break_glass_not_found: 'This request no longer exists.',
  break_glass_already_open: 'You already have emergency access open. End it first.',
  break_glass_not_open: 'The emergency access is not open.',
  break_glass_expired: 'The emergency access expired.',
  break_glass_required: 'This record is outside the emergency access.',
  staff_role_required: 'Your role may not do this.',
  second_factor_required: 'Sign in again with your authenticator code to do this.',
  validation_failed: 'Check the account id and the ticket reference.',
};

/** Plain-words text for a failed call, from the stable problem code. */
export function breakGlassProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    const known = PROBLEMS[error.code];
    if (known) return known;
    if (error.status === 403) return 'Your role may not do this.';
    return `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}

/** Whether the failure means the open session is over (the view then returns to the list). */
export function sessionOver(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'break_glass_expired' || error.code === 'break_glass_not_open')
  );
}
