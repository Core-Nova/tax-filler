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
}

export type ApplicationErrorKey =
  | 'accountant.profile.nameMissing'
  | 'accountant.profile.nameTooLong'
  | 'accountant.profile.numberTooLong';

export const NAME_MAX = 120;
export const NUMBER_MAX = 40;

/** The person may send (again) when there is no request yet, or it waits, or it was turned down. */
export function canEdit(profile: AccountantProfile | null): boolean {
  return profile === null || profile.status === 'pending' || profile.status === 'rejected';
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
