import { ROLES, type RoleName } from '@taxfiller/authz';

import { ApiError } from '../../../api/http';

export type UserStatus = 'active' | 'locked' | 'unverified' | 'deletion_requested';

export interface AdminUser {
  id: string;
  email: string;
  status: UserStatus;
  roles: string[];
  createdAt: string;
  lastSignInAt: string | null;
  mfaEnabled: boolean;
}

export interface UserSession {
  id: string;
  createdAt: string;
  lastSeenAt: string;
}

export type UserAction = 'lock' | 'unlock' | 'resend-verification' | 'sign-out-everywhere';

/** Roles an administrator may switch; TAX_USER is always kept and is not one of them. */
export const FIXED_ROLE = 'TAX_USER' satisfies RoleName;
export const EDITABLE_ROLES: readonly RoleName[] = (Object.keys(ROLES) as RoleName[]).filter(
  (role) => role !== FIXED_ROLE,
);

const STATUS_TEXT: Record<UserStatus, string> = {
  active: 'Active',
  locked: 'Locked',
  unverified: 'Email not verified',
  deletion_requested: 'Deletion requested',
};

export function statusText(status: UserStatus): string {
  return STATUS_TEXT[status] ?? status;
}

/** Only an administrator may change roles. */
export function mayEditRoles(staffRoles: readonly string[]): boolean {
  return staffRoles.includes('ADMIN');
}

/** The roles to send: the chosen editable ones plus TAX_USER, in a stable order. */
export function rolesPayload(selected: readonly string[]): string[] {
  const chosen = EDITABLE_ROLES.filter((role) => selected.includes(role));
  return [FIXED_ROLE, ...chosen];
}

export function sameRoles(a: readonly string[], b: readonly string[]): boolean {
  return rolesPayload(a).join() === rolesPayload(b).join();
}

export function rolesText(roles: readonly string[]): string {
  return rolesPayload(roles).join(', ');
}

const PROBLEMS: Record<string, string> = {
  admin_account_protected: "Support staff cannot change an administrator's account.",
  cannot_lock_self: 'You cannot lock your own account.',
  cannot_remove_own_admin: 'You cannot remove your own administrator role.',
  already_verified: 'This email address is already verified.',
  user_not_found: 'This account no longer exists.',
  email_required: 'Enter the exact email address.',
  admin_required: 'Only an administrator may change roles.',
  support_or_admin_required: 'Your role may not use the Users section.',
  // codes of the shared decision function (PV06); the two above are the codes from before it
  staff_role_required: 'Your role may not use this section.',
  second_factor_required: 'Sign in again with your authenticator code to use this section.',
};

/** Plain-words text for a failed call, from the stable problem code. */
export function problemText(error: unknown): string {
  if (error instanceof ApiError) {
    const known = PROBLEMS[error.code];
    if (known) return known;
    if (error.status === 403) return 'Your role may not do this.';
    if (error.status === 429) return 'Too many requests. Wait a moment and try again.';
    return `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}
