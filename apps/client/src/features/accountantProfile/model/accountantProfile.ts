import type { AcceptedDocument } from '@taxfiller/api-types';

/** Where a request to work as an accountant stands (BFF `AccountantProfile`, N01). */
export type AccountantStatus = 'pending' | 'verified' | 'rejected' | 'suspended';

export interface AccountantProfile {
  status: AccountantStatus;
  displayName: string;
  registrationNumber: string | null;
  submittedAt: string;
  decidedAt: string | null;
  decisionReason: string | null;
}

export interface AccountantApplication {
  displayName: string;
  registrationNumber: string | null;
  /** V46: the accountant terms, while none are on record. */
  acceptances?: AcceptedDocument[];
}

export type ApplicationErrorKey =
  | 'accountant.profile.nameMissing'
  | 'accountant.profile.nameTooLong'
  | 'accountant.profile.numberTooLong';

export const NAME_MAX = 120;
export const NUMBER_MAX = 40;

/** The system reason of a profile the person suspended by going back to a personal account (AC02). */
export const DOWNGRADED_BY_USER = 'downgraded_by_user';

/** Suspended by the person's own downgrade: a new request may be sent. */
export function isSelfDowngraded(profile: AccountantProfile | null): boolean {
  return profile?.status === 'suspended' && profile.decisionReason === DOWNGRADED_BY_USER;
}

/**
 * The person may send (again) when there is no request yet, or it waits, or it was turned down, or they went back to a
 * personal account themselves (AC02).
 */
export function canEdit(profile: AccountantProfile | null): boolean {
  return (
    profile === null ||
    profile.status === 'pending' ||
    profile.status === 'rejected' ||
    isSelfDowngraded(profile)
  );
}

/** The trimmed application, or the message keys of what is wrong with it (the BFF and identity check again). */
export function toApplication(
  name: string,
  number: string,
): { ok: true; value: AccountantApplication } | { ok: false; errors: ApplicationErrorKey[] } {
  const displayName = name.trim();
  const registrationNumber = number.trim();
  const errors: ApplicationErrorKey[] = [];
  if (!displayName) errors.push('accountant.profile.nameMissing');
  if (displayName.length > NAME_MAX) errors.push('accountant.profile.nameTooLong');
  if (registrationNumber.length > NUMBER_MAX) errors.push('accountant.profile.numberTooLong');
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: { displayName, registrationNumber: registrationNumber || null } };
}

export function statusKey(status: AccountantStatus) {
  return `accountant.profile.status.${status}` as const;
}

/** The status line of a profile; a self downgrade reads as such, not as a staff suspension. */
export function profileStatusKey(profile: AccountantProfile) {
  return isSelfDowngraded(profile)
    ? ('accountant.profile.status.downgraded' as const)
    : statusKey(profile.status);
}
