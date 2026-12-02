// GENERATED from contracts/permissions/catalogue.yaml by scripts/authz-gen.mjs. Do not edit:
// change the catalogue and run `pnpm authz:gen`.

export type Permission =
  | 'case.read'
  | 'case.write'
  | 'case.personal.reveal'
  | 'case.manage'
  | 'document.read'
  | 'document.upload'
  | 'filing.prepare'
  | 'filing.approve'
  | 'filing.submit'
  | 'account.delete'
  | 'account.export'
  | 'account.manage'
  | 'grant.create'
  | 'grant.revoke'
  | 'grant.read.own'
  | 'grant.accept'
  | 'grant.use'
  | 'audit.read.own'
  | 'admin.users.read'
  | 'admin.users.roles'
  | 'breakglass.request'
  | 'breakglass.approve'
  | 'admin.flags.write'
  | 'admin.system.versions'
  | 'admin.rulepacks.publish'
  | 'usage.read'
  | 'audit.read.all';
export type Condition = 'secondApprover' | 'breakGlass' | 'ownGrant';
export type RoleName = 'TAX_USER' | 'ACCOUNTANT' | 'SUPPORT' | 'ADMIN' | 'ANALYST';
export type ServiceName =
  'filing-service' | 'submission-service' | 'document-service' | 'audit-service';
export type DenyReason =
  | 'not_found'
  | 'permission_missing'
  | 'owner_in_person_required'
  | 'second_factor_required'
  | 'grant_expired'
  | 'grant_year_mismatch'
  | 'staff_role_required'
  | 'staff_client_required'
  | 'break_glass_required'
  | 'case_locked';

export interface PermissionInfo {
  readonly description: string;
  readonly audience: 'user' | 'staff';
  /** Only the owner in person, never a delegate or staff (services are exempt). */
  readonly inPerson: boolean;
}

/** A named set of permissions; `conditional` ones are held only while their condition holds. */
export interface Bundle {
  readonly description: string;
  readonly permissions: readonly Permission[];
  readonly conditional: Readonly<Partial<Record<Permission, Condition>>>;
}

export interface RoleBundle extends Bundle {
  readonly kind: 'user' | 'staff';
}

export interface ServiceSet {
  readonly clientId: string;
  /** Whether identity-service issues this client today. */
  readonly registered: boolean;
  readonly permissions: readonly Permission[];
}

export const PERMISSIONS: Readonly<Record<Permission, PermissionInfo>> = {
  'case.read': {
    description: 'Read a tax case, its answers and its computed result',
    audience: 'user',
    inPerson: false,
  },
  'case.write': {
    description: 'Change the answers and data of a tax case',
    audience: 'user',
    inPerson: false,
  },
  'case.personal.reveal': {
    description: 'See personal identifiers in full (EGN, IBAN) instead of masked',
    audience: 'user',
    inPerson: true,
  },
  'case.manage': {
    description: 'Open a new tax case or abandon one',
    audience: 'user',
    inPerson: true,
  },
  'document.read': {
    description: 'Read uploaded documents, their pages and scan results',
    audience: 'user',
    inPerson: false,
  },
  'document.upload': {
    description: 'Upload, replace or delete a document in a case',
    audience: 'user',
    inPerson: false,
  },
  'filing.prepare': {
    description: 'Prepare a return from a case (form rows, PDF preview)',
    audience: 'user',
    inPerson: false,
  },
  'filing.approve': {
    description: 'Approve a prepared return as correct',
    audience: 'user',
    inPerson: true,
  },
  'filing.submit': {
    description: 'Submit an approved return to the tax authority',
    audience: 'user',
    inPerson: true,
  },
  'account.delete': {
    description: 'Delete the account and erase its data',
    audience: 'user',
    inPerson: true,
  },
  'account.export': {
    description: 'Download all data of the account',
    audience: 'user',
    inPerson: true,
  },
  'account.manage': {
    description: 'Read and change own sign-in settings (profile, second factor, sessions)',
    audience: 'user',
    inPerson: true,
  },
  'grant.create': {
    description: 'Give an accountant access to own cases',
    audience: 'user',
    inPerson: true,
  },
  'grant.revoke': { description: 'End a grant of access', audience: 'user', inPerson: false },
  'grant.read.own': {
    description: 'List the grants and invitations one gave or holds',
    audience: 'user',
    inPerson: false,
  },
  'grant.accept': {
    description: 'Accept an invitation to act for a client (accountant in person)',
    audience: 'user',
    inPerson: true,
  },
  'grant.use': {
    description: 'Act for the client under a grant (exchange for a delegated token)',
    audience: 'user',
    inPerson: false,
  },
  'audit.read.own': {
    description: 'Read the audit trail of own data',
    audience: 'user',
    inPerson: false,
  },
  'admin.users.read': {
    description: 'Look up user accounts in the admin panel (no tax data)',
    audience: 'staff',
    inPerson: false,
  },
  'admin.users.roles': {
    description: 'Change the roles of a user account',
    audience: 'staff',
    inPerson: false,
  },
  'breakglass.request': {
    description: "Ask for a break-glass session on one user's data (ticket and reason)",
    audience: 'staff',
    inPerson: false,
  },
  'breakglass.approve': {
    description: "Approve or reject another staff member's break-glass request",
    audience: 'staff',
    inPerson: false,
  },
  'admin.flags.write': {
    description: 'Change feature flag overrides',
    audience: 'staff',
    inPerson: false,
  },
  'admin.system.versions': {
    description: 'Read the version of every service and any drift (no personal data)',
    audience: 'staff',
    inPerson: false,
  },
  'admin.rulepacks.publish': {
    description: 'Publish a tax-engine rule pack version',
    audience: 'staff',
    inPerson: false,
  },
  'usage.read': {
    description: 'Read usage counters (no personal data)',
    audience: 'staff',
    inPerson: false,
  },
  'audit.read.all': {
    description: 'Read the audit trail of every user',
    audience: 'staff',
    inPerson: false,
  },
};

export const CONDITIONS: Readonly<Record<Condition, string>> = {
  secondApprover: 'A second staff member approves before the action takes effect',
  breakGlass: "Only in a recorded break-glass session for the record's owner, read only",
  ownGrant: "Only on the grant the caller's delegated token was exchanged under",
};

export const ROLES: Readonly<Record<RoleName, RoleBundle>> = {
  TAX_USER: {
    kind: 'user',
    description: 'A person filing their own return; data access comes from the owner relationship',
    permissions: [],
    conditional: {},
  },
  ACCOUNTANT: {
    kind: 'user',
    description: 'A tax user who may hold grants from clients (the delegate relationship)',
    permissions: [],
    conditional: {},
  },
  SUPPORT: {
    kind: 'staff',
    description: 'Customer support',
    permissions: ['admin.users.read', 'usage.read', 'breakglass.request'],
    conditional: { 'case.read': 'breakGlass', 'document.read': 'breakGlass' },
  },
  ADMIN: {
    kind: 'staff',
    description: 'Runs the platform (accounts, flags, rule packs)',
    permissions: [
      'admin.users.read',
      'admin.users.roles',
      'admin.flags.write',
      'admin.system.versions',
      'usage.read',
      'audit.read.all',
      'breakglass.approve',
    ],
    conditional: { 'admin.rulepacks.publish': 'secondApprover' },
  },
  ANALYST: {
    kind: 'staff',
    description: 'Reads usage numbers',
    permissions: ['usage.read'],
    conditional: {},
  },
};

export const RELATIONSHIPS: Readonly<Record<'owner' | 'delegate', Bundle>> = {
  owner: {
    description: 'The caller is the subject whose data it is and acts without a delegate',
    permissions: [
      'case.read',
      'case.write',
      'case.personal.reveal',
      'case.manage',
      'document.read',
      'document.upload',
      'filing.prepare',
      'filing.approve',
      'filing.submit',
      'account.delete',
      'account.export',
      'account.manage',
      'grant.create',
      'grant.revoke',
      'grant.read.own',
      'grant.accept',
      'grant.use',
      'audit.read.own',
    ],
    conditional: {},
  },
  delegate: {
    description: 'The caller acts for the subject under a grant, within its scopes and tax years',
    permissions: [],
    conditional: { 'grant.revoke': 'ownGrant', 'grant.use': 'ownGrant' },
  },
};

/** Grant scope to the permission a delegate gets from it. */
export const DELEGATE_SCOPES: Readonly<Record<string, Permission>> = {
  'case:read': 'case.read',
  'case:write': 'case.write',
  'documents:read': 'document.read',
  'documents:write': 'document.upload',
  'filing:prepare': 'filing.prepare',
};

export const SERVICE_SETS: Readonly<Record<ServiceName, ServiceSet>> = {
  'filing-service': {
    clientId: 'taxfiller-filing-service',
    registered: false,
    permissions: ['case.read'],
  },
  'submission-service': {
    clientId: 'taxfiller-submission-service',
    registered: false,
    permissions: ['case.read', 'case.personal.reveal', 'filing.submit'],
  },
  'document-service': {
    clientId: 'taxfiller-document-service',
    registered: false,
    permissions: ['document.read'],
  },
  'audit-service': {
    clientId: 'taxfiller-audit-service',
    registered: false,
    permissions: ['audit.read.all'],
  },
};

/** OAuth clients (`azp`) through which staff permissions may be used. */
export const STAFF_CLIENTS: readonly string[] = ['taxfiller-admin'];

/** Why a request was refused: for audit and logs, never shown to the client. */
export const DENY_REASONS: Readonly<Record<DenyReason, string>> = {
  not_found: 'The record does not exist or the caller may not know it exists (answered as 404)',
  permission_missing: 'No bundle of the caller holds the permission',
  owner_in_person_required: 'The permission is in-person and the caller is a delegate or staff',
  second_factor_required: 'The session has no second factor and the action needs one',
  grant_expired: 'The grant the delegate acts under has ended or was revoked',
  grant_year_mismatch: 'The grant does not cover the tax year of the record',
  staff_role_required: 'The action needs a staff role the caller does not hold',
  staff_client_required:
    'Staff permissions are used only through the admin client (azp), not another app',
  break_glass_required: 'Support reads user data only in a break-glass session for its owner',
  case_locked: 'The case is being filed or was filed and its data no longer changes',
};
