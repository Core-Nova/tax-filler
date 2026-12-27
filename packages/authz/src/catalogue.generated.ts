// GENERATED from contracts/permissions/catalogue.yaml by scripts/authz-gen.mjs. Do not edit:
// change the catalogue and run `pnpm authz:gen`.

export type Permission =
  | 'case.read'
  | 'case.write'
  | 'case.personal.reveal'
  | 'case.manage'
  | 'case.create'
  | 'document.read'
  | 'document.upload'
  | 'filing.prepare'
  | 'filing.approve'
  | 'filing.submit'
  | 'account.delete'
  | 'account.export'
  | 'account.manage'
  | 'account.contact.read'
  | 'grant.create'
  | 'grant.revoke'
  | 'grant.read.own'
  | 'grant.accept'
  | 'grant.use'
  | 'firm.create'
  | 'firm.join'
  | 'audit.read.own'
  | 'admin.users.read'
  | 'admin.users.roles'
  | 'breakglass.request'
  | 'breakglass.approve'
  | 'admin.flags.write'
  | 'admin.system.versions'
  | 'admin.templates.read'
  | 'admin.templates.send'
  | 'admin.rulepacks.publish'
  | 'usage.read'
  | 'support.inbox'
  | 'help.articles.write'
  | 'audit.read.all'
  | 'jurisdiction.pack.read'
  | 'workspace.read'
  | 'workspace.manage'
  | 'client.create'
  | 'client.archive'
  | 'client.invite'
  | 'slots.read'
  | 'slots.manage'
  | 'plans.refunds'
  | 'firm.read'
  | 'firm.manage'
  | 'firm.members.manage'
  | 'audit.read.firm'
  | 'client.read'
  | 'client.write'
  | 'client.assign'
  | 'client.offboard'
  | 'client.restricted.read'
  | 'client.special.read'
  | 'proposal.write'
  | 'poa.write'
  | 'job.read'
  | 'job.write'
  | 'job.review'
  | 'job.file'
  | 'meeting.write'
  | 'time.submit'
  | 'time.approve'
  | 'invoice.read'
  | 'invoice.issue'
  | 'invoice.credit'
  | 'aml.read'
  | 'aml.write'
  | 'aml.approve'
  | 'accounting.read'
  | 'accounting.write'
  | 'accounting.close'
  | 'accounting.payroll.read'
  | 'accounting.payroll.write'
  | 'accounting.payroll.close'
  | 'mail.read'
  | 'mail.send'
  | 'triage.manage'
  | 'comment.write'
  | 'automation.manage'
  | 'report.read'
  | 'portal.read'
  | 'portal.upload'
  | 'portal.approve'
  | 'portal.sign'
  | 'portal.pay'
  | 'portal.message'
  | 'portal.colleagues';
export type Condition =
  | 'secondApprover'
  | 'breakGlass'
  | 'ownGrant'
  | 'slotAvailable'
  | 'tierAccountant'
  | 'jurisdictionOpen';
export type RoleName = 'TAX_USER' | 'ACCOUNTANT' | 'SUPPORT' | 'ADMIN' | 'ANALYST';
export type FirmRoleName = 'partner' | 'accountant' | 'assistant' | 'reception' | 'read-only';
export type ServiceName =
  | 'filing-service'
  | 'submission-service'
  | 'document-service'
  | 'audit-service'
  | 'notification-service';
export type RelationshipName =
  'owner' | 'delegate' | 'member' | 'contact' | 'custodian' | 'workspace' | 'everyone';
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
  | 'case_locked'
  | 'member_inactive'
  | 'partner_only'
  | 'reviewer_must_differ'
  | 'accountant_not_verified'
  | 'grant_country_mismatch'
  | 'slot_limit_reached'
  | 'jurisdiction_not_open'
  | 'tier_required'
  | 'workspace_mismatch'
  | 'filer_not_authorised';

export interface PermissionInfo {
  readonly description: string;
  readonly audience: 'user' | 'staff' | 'firm' | 'portal' | 'workspace';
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
  'case.create': {
    description: 'Open a new tax case for a taxpayer in an open country and year',
    audience: 'user',
    inPerson: false,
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
  'account.contact.read': {
    description: 'Read where an account can be reached (its verified e-mail), to send it a notice',
    audience: 'user',
    inPerson: false,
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
  'firm.create': {
    description: 'Create an accountancy firm and become its partner',
    audience: 'user',
    inPerson: true,
  },
  'firm.join': {
    description: 'Accept an invitation to join a firm or its client portal',
    audience: 'user',
    inPerson: true,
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
  'admin.templates.read': {
    description: 'List e-mail templates and preview them with sample values (no user data)',
    audience: 'staff',
    inPerson: false,
  },
  'admin.templates.send': {
    description: "Send a template's sample e-mail to the signed-in admin's own address",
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
  'support.inbox': {
    description: "Read, answer and close people's support requests in the admin panel (OP08)",
    audience: 'staff',
    inPerson: false,
  },
  'help.articles.write': {
    description: "Write, edit, publish and unpublish the app's help articles (OP08)",
    audience: 'staff',
    inPerson: false,
  },
  'audit.read.all': {
    description: 'Read the audit trail of every user',
    audience: 'staff',
    inPerson: false,
  },
  'jurisdiction.pack.read': {
    description: "Read a country's rule pack for a tax year (open packs; drafts for admins)",
    audience: 'user',
    inPerson: false,
  },
  'workspace.read': {
    description: 'See the workspace, its clients and its settings',
    audience: 'workspace',
    inPerson: false,
  },
  'workspace.manage': {
    description: "Change the workspace's name and settings",
    audience: 'workspace',
    inPerson: false,
  },
  'client.create': {
    description: 'Add a managed taxpayer (a client without an account) to the workspace',
    audience: 'workspace',
    inPerson: false,
  },
  'client.archive': {
    description: 'Archive a client of the workspace or take an archived one back',
    audience: 'workspace',
    inPerson: false,
  },
  'client.invite': {
    description: 'Invite a client to give the workspace a grant to their own account',
    audience: 'workspace',
    inPerson: false,
  },
  'slots.read': {
    description: "See the workspace's client slots for a season and how many are used",
    audience: 'workspace',
    inPerson: false,
  },
  'slots.manage': {
    description: 'Set how many client slots a workspace has for a season',
    audience: 'staff',
    inPerson: false,
  },
  'plans.refunds': {
    description: "Record that a person's paid plan refund was paid back by hand (reference only)",
    audience: 'staff',
    inPerson: false,
  },
  'firm.read': {
    description: "See the firm's profile, members, teams and absences",
    audience: 'firm',
    inPerson: false,
  },
  'firm.manage': {
    description: 'Change firm settings, roles, teams, services and templates',
    audience: 'firm',
    inPerson: false,
  },
  'firm.members.manage': {
    description: 'Invite, change and deactivate members and hand over their work',
    audience: 'firm',
    inPerson: false,
  },
  'audit.read.firm': {
    description: "Read who reached the firm's records (audit trail of the firm)",
    audience: 'firm',
    inPerson: false,
  },
  'client.read': {
    description: 'Read client groups, entities, contacts, facts and engagements',
    audience: 'firm',
    inPerson: false,
  },
  'client.write': {
    description: 'Create and edit client groups, entities, contacts, facts and engagements',
    audience: 'firm',
    inPerson: false,
  },
  'client.assign': {
    description: 'Change who works on a client and restrict access to it',
    audience: 'firm',
    inPerson: false,
  },
  'client.offboard': {
    description: 'Offboard a client or take a former client back',
    audience: 'firm',
    inPerson: false,
  },
  'client.restricted.read': {
    description: 'See restricted clients without being assigned to them',
    audience: 'firm',
    inPerson: false,
  },
  'client.special.read': {
    description: "Open clients' papers with special data (health, offences)",
    audience: 'firm',
    inPerson: false,
  },
  'proposal.write': {
    description: 'Draft, send and withdraw proposals and engagement letters',
    audience: 'firm',
    inPerson: false,
  },
  'poa.write': {
    description: 'Record powers of attorney and KEP certificates with their expiry',
    audience: 'firm',
    inPerson: false,
  },
  'job.read': {
    description: 'Read jobs, tasks, deadlines, document requests, approvals and letters',
    audience: 'firm',
    inPerson: false,
  },
  'job.write': {
    description: 'Create and work on jobs, tasks, checklists, requests and letters',
    audience: 'firm',
    inPerson: false,
  },
  'job.review': {
    description: 'Approve a job or send it back as its reviewer',
    audience: 'firm',
    inPerson: false,
  },
  'job.file': {
    description: 'Record a job as filed with the NRA number and date',
    audience: 'firm',
    inPerson: false,
  },
  'meeting.write': {
    description: 'Book, move and cancel meetings and booking slots',
    audience: 'firm',
    inPerson: false,
  },
  'time.submit': {
    description: 'Record own time and submit own weekly timesheet',
    audience: 'firm',
    inPerson: false,
  },
  'time.approve': {
    description: "Approve or send back other members' timesheets",
    audience: 'firm',
    inPerson: false,
  },
  'invoice.read': {
    description: "Read the firm's invoices to clients, payments and extra work",
    audience: 'firm',
    inPerson: false,
  },
  'invoice.issue': {
    description: 'Issue invoices, record payments and extra work, send reminders',
    audience: 'firm',
    inPerson: false,
  },
  'invoice.credit': {
    description: 'Issue credit notes and write off amounts',
    audience: 'firm',
    inPerson: false,
  },
  'aml.read': {
    description: 'Read AML (ZMIP) files, risk ratings and the training log',
    audience: 'firm',
    inPerson: false,
  },
  'aml.write': {
    description: 'Fill in and submit AML files and record training',
    audience: 'firm',
    inPerson: false,
  },
  'aml.approve': {
    description: 'Approve a high-risk AML file before work starts',
    audience: 'firm',
    inPerson: false,
  },
  'accounting.read': {
    description: "Read clients' accounting profiles, VAT months, company tax years and books",
    audience: 'firm',
    inPerson: false,
  },
  'accounting.write': {
    description: 'Edit accounting profiles, VAT ledgers, company tax figures and journal entries',
    audience: 'firm',
    inPerson: false,
  },
  'accounting.close': {
    description: 'Approve, close, file and reopen a VAT month, a tax year or the books',
    audience: 'firm',
    inPerson: false,
  },
  'accounting.payroll.read': {
    description: "Read clients' employees, contracts, absences and payroll months",
    audience: 'firm',
    inPerson: false,
  },
  'accounting.payroll.write': {
    description: 'Edit employees, contracts and absences and compute a payroll month',
    audience: 'firm',
    inPerson: false,
  },
  'accounting.payroll.close': {
    description: 'Approve, close, file and reopen a payroll month',
    audience: 'firm',
    inPerson: false,
  },
  'mail.read': {
    description: 'Read shared mailboxes, threads and client messages',
    audience: 'firm',
    inPerson: false,
  },
  'mail.send': {
    description: "Send e-mail and messages to clients in the firm's name",
    audience: 'firm',
    inPerson: false,
  },
  'triage.manage': {
    description: 'Assign, snooze, file and close triage items',
    audience: 'firm',
    inPerson: false,
  },
  'comment.write': {
    description: 'Comment on firm records and mention colleagues',
    audience: 'firm',
    inPerson: false,
  },
  'automation.manage': {
    description: 'Create, change and pause automations',
    audience: 'firm',
    inPerson: false,
  },
  'report.read': {
    description: 'Read firm reports, workload, the planner and the audit of client access',
    audience: 'firm',
    inPerson: false,
  },
  'portal.read': {
    description: 'See own requests, documents, approvals, invoices and messages',
    audience: 'portal',
    inPerson: false,
  },
  'portal.upload': {
    description: 'Upload requested documents and tell the firm about changes',
    audience: 'portal',
    inPerson: false,
  },
  'portal.approve': {
    description: 'Approve prepared work or ask the firm a question about it',
    audience: 'portal',
    inPerson: false,
  },
  'portal.sign': {
    description: 'Sign proposals, engagement letters and powers of attorney',
    audience: 'portal',
    inPerson: false,
  },
  'portal.pay': {
    description: "Pay the firm's invoices online",
    audience: 'portal',
    inPerson: false,
  },
  'portal.message': {
    description: 'Write to the firm and book or move meetings',
    audience: 'portal',
    inPerson: false,
  },
  'portal.colleagues': {
    description: 'Invite colleagues of the client to the portal',
    audience: 'portal',
    inPerson: false,
  },
};

export const CONDITIONS: Readonly<Record<Condition, string>> = {
  secondApprover: 'A second staff member approves before the action takes effect',
  breakGlass: "Only in a recorded break-glass session for the record's owner, read only",
  ownGrant: "Only on the grant the caller's delegated token was exchanged under",
  slotAvailable: 'A free client slot for the season, or the client already holds one',
  tierAccountant: 'The acting person has the accountant tier (`tier`, `act.tier` if exchanged)',
  jurisdictionOpen: 'The country and year are open (case.create, pack reads; staff exempt)',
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
    permissions: ['admin.users.read', 'usage.read', 'breakglass.request', 'support.inbox'],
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
      'admin.templates.read',
      'admin.templates.send',
      'usage.read',
      'support.inbox',
      'help.articles.write',
      'audit.read.all',
      'breakglass.approve',
      'jurisdiction.pack.read',
      'slots.read',
      'slots.manage',
      'plans.refunds',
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

/** Firm roles (token `ws_roles`) and their bundles, in the order a member's roles are tried. */
export const FIRM_ROLES: Readonly<Record<FirmRoleName, Bundle>> = {
  partner: {
    description: "Runs the firm; approves high-risk clients, credits and other members' time",
    permissions: [
      'firm.read',
      'firm.manage',
      'firm.members.manage',
      'audit.read.firm',
      'client.read',
      'client.write',
      'client.assign',
      'client.offboard',
      'client.restricted.read',
      'client.special.read',
      'proposal.write',
      'poa.write',
      'job.read',
      'job.write',
      'job.review',
      'job.file',
      'meeting.write',
      'time.submit',
      'time.approve',
      'invoice.read',
      'invoice.issue',
      'invoice.credit',
      'aml.read',
      'aml.write',
      'aml.approve',
      'accounting.read',
      'accounting.write',
      'accounting.close',
      'accounting.payroll.read',
      'accounting.payroll.write',
      'accounting.payroll.close',
      'mail.read',
      'mail.send',
      'triage.manage',
      'comment.write',
      'automation.manage',
      'report.read',
    ],
    conditional: {},
  },
  accountant: {
    description: "Prepares and reviews clients' work, files it and talks to clients",
    permissions: [
      'firm.read',
      'client.read',
      'client.write',
      'client.special.read',
      'proposal.write',
      'poa.write',
      'job.read',
      'job.write',
      'job.review',
      'job.file',
      'meeting.write',
      'time.submit',
      'invoice.read',
      'aml.read',
      'aml.write',
      'accounting.read',
      'accounting.write',
      'accounting.close',
      'accounting.payroll.read',
      'accounting.payroll.write',
      'accounting.payroll.close',
      'mail.read',
      'mail.send',
      'triage.manage',
      'comment.write',
      'report.read',
    ],
    conditional: {},
  },
  assistant: {
    description: 'Collects documents, keeps tasks moving and books meetings',
    permissions: [
      'firm.read',
      'client.read',
      'job.read',
      'job.write',
      'meeting.write',
      'time.submit',
      'invoice.read',
      'aml.read',
      'aml.write',
      'accounting.read',
      'accounting.write',
      'mail.read',
      'mail.send',
      'triage.manage',
      'comment.write',
    ],
    conditional: {},
  },
  reception: {
    description: 'Answers the shared inboxes and the phone, books meetings',
    permissions: [
      'firm.read',
      'client.read',
      'job.read',
      'meeting.write',
      'mail.read',
      'mail.send',
      'triage.manage',
      'comment.write',
    ],
    conditional: {},
  },
  'read-only': {
    description: 'Reads clients, work, invoices and reports; changes nothing',
    permissions: [
      'firm.read',
      'client.read',
      'job.read',
      'invoice.read',
      'accounting.read',
      'report.read',
    ],
    conditional: {},
  },
};

export const RELATIONSHIPS: Readonly<Record<RelationshipName, Bundle>> = {
  owner: {
    description: 'The caller is the subject whose data it is and acts without a delegate',
    permissions: [
      'case.read',
      'case.write',
      'case.personal.reveal',
      'case.manage',
      'case.create',
      'document.read',
      'document.upload',
      'filing.prepare',
      'filing.approve',
      'filing.submit',
      'account.delete',
      'account.export',
      'account.manage',
      'account.contact.read',
      'grant.create',
      'grant.revoke',
      'grant.read.own',
      'grant.accept',
      'grant.use',
      'audit.read.own',
      'firm.create',
      'firm.join',
      'jurisdiction.pack.read',
    ],
    conditional: {},
  },
  delegate: {
    description: 'The caller acts for the subject under a grant, within its scopes and tax years',
    permissions: [],
    conditional: {
      'grant.revoke': 'ownGrant',
      'grant.use': 'ownGrant',
      'case.create': 'slotAvailable',
    },
  },
  member: {
    description: 'An active member of the firm that owns the record, with their firm roles',
    permissions: [],
    conditional: {},
  },
  contact: {
    description: "A portal contact of the record's client, with the rights the firm gave them",
    permissions: [
      'portal.read',
      'portal.upload',
      'portal.approve',
      'portal.sign',
      'portal.pay',
      'portal.message',
      'portal.colleagues',
    ],
    conditional: {},
  },
  custodian: {
    description: 'A workspace member acting for a managed taxpayer of the workspace (`ws`)',
    permissions: ['case.read', 'case.write', 'document.read', 'document.upload', 'filing.prepare'],
    conditional: {
      'case.create': 'slotAvailable',
      'client.archive': 'tierAccountant',
      'workspace.read': 'tierAccountant',
      'slots.read': 'tierAccountant',
    },
  },
  workspace: {
    description: 'An accountant in person in their own workspace (`ws` without `ws_roles`)',
    permissions: [],
    conditional: {
      'workspace.read': 'tierAccountant',
      'workspace.manage': 'tierAccountant',
      'client.create': 'tierAccountant',
      'client.archive': 'tierAccountant',
      'client.invite': 'tierAccountant',
      'slots.read': 'tierAccountant',
    },
  },
  everyone: {
    description: 'Any signed-in person, for platform reference data (open jurisdiction packs)',
    permissions: ['jurisdiction.pack.read'],
    conditional: {},
  },
};

/** Grant scope to the permission a delegate gets from it. */
export const DELEGATE_SCOPES: Readonly<Record<string, Permission>> = {
  'case:read': 'case.read',
  'case:create': 'case.create',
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
  'notification-service': {
    clientId: 'taxfiller-notification-service',
    registered: true,
    permissions: ['account.contact.read'],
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
  member_inactive: "The caller's firm membership was deactivated after the token was issued",
  partner_only: 'Only a partner of the firm holds the permission',
  reviewer_must_differ: 'The reviewer of a job must be someone other than its preparer',
  accountant_not_verified:
    'The caller has no verified accountant profile (checked by identity-service)',
  grant_country_mismatch: 'The grant does not cover the country of the record',
  slot_limit_reached: 'Every client slot of the workspace for the season is in use',
  jurisdiction_not_open:
    'The country and year are not open (draft, retired, closed or switched off)',
  tier_required: 'The action needs the accountant tier and the account is personal',
  workspace_mismatch: "The token's workspace is not the workspace in custody of the taxpayer",
  filer_not_authorised: "The member holds no valid filing power of attorney for the job's entity",
};

/** Deny reasons returned by a record's state machine guard, never by the decision function. */
export const WORKFLOW_DENY_REASONS: readonly DenyReason[] = [
  'reviewer_must_differ',
  'accountant_not_verified',
  'filer_not_authorised',
];
