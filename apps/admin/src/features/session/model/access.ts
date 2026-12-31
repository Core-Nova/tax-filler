import { ROLES, type RoleName } from '@taxfiller/authz';

/** The catalogue's staff roles: the roles that may use the admin panel. */
export const STAFF_ROLES: readonly RoleName[] = (Object.keys(ROLES) as RoleName[]).filter(
  (role) => ROLES[role].kind === 'staff',
);

export type AdminRole = Extract<RoleName, 'ADMIN' | 'SUPPORT' | 'ANALYST'>;

export interface Section {
  id: string;
  path: string;
  label: string;
  /** Roles that may open the section. The BFF and the upstream services check again. */
  roles: readonly AdminRole[];
  /** Set for sections that are not built yet: the phase that delivers them. */
  comingIn?: string;
  summary: string;
}

/** Every section of the panel in navigation order; the navigation shows only what the role may use. */
export const SECTIONS: readonly Section[] = [
  {
    id: 'overview',
    path: '/',
    label: 'Overview',
    roles: ['ADMIN', 'SUPPORT', 'ANALYST'],
    summary: 'What you can do here.',
  },
  {
    id: 'flags',
    path: '/flags',
    label: 'Feature flags',
    roles: ['ADMIN'],
    summary: 'Switch features on or off, set a rollout percentage, allow lists and roles.',
  },
  {
    id: 'users',
    path: '/users',
    label: 'Users',
    roles: ['ADMIN', 'SUPPORT'],
    summary: 'Find a user by email, lock, unlock, resend verification, sign out everywhere.',
  },
  {
    id: 'accountants',
    path: '/accountants',
    label: 'Accountants',
    roles: ['ADMIN', 'SUPPORT'],
    summary:
      'Requests to work as an accountant: check them, then approve, reject or suspend (admins).',
  },
  {
    id: 'emergency',
    path: '/emergency-access',
    label: 'Emergency access',
    roles: ['ADMIN', 'SUPPORT'],
    summary:
      "Read one user's case for a support ticket after a second staff member approves (support asks, admins approve).",
  },
  {
    id: 'support',
    path: '/support',
    label: 'Support inbox',
    roles: ['ADMIN', 'SUPPORT'],
    summary: 'Requests people sent from the app: read, answer and close them.',
  },
  {
    id: 'refunds',
    path: '/refunds',
    label: 'Refunds',
    roles: ['ADMIN'],
    summary:
      'Paid-plan refunds owed after a withdrawal: see what waits, find an account by email, mark a refund paid.',
  },
  {
    id: 'deletions',
    path: '/firm-deletions',
    label: 'Firm deletions',
    roles: ['ADMIN', 'SUPPORT'],
    summary: 'Deletions of firms and client groups: where each stands. Read only.',
  },
  {
    id: 'usage',
    path: '/usage',
    label: 'Usage',
    roles: ['ADMIN', 'ANALYST'],
    summary: 'Funnel, sign-ups per day, scanner results. No personal data.',
  },
  {
    id: 'reports',
    path: '/reports',
    label: 'Reports',
    roles: ['ADMIN', 'ANALYST'],
    summary: 'Monthly totals and a CSV download.',
  },
  {
    id: 'email',
    path: '/email',
    label: 'Email templates',
    roles: ['ADMIN'],
    summary:
      'Every email in Bulgarian and English with sample values, and a test send to yourself.',
  },
  {
    id: 'help',
    path: '/help-articles',
    label: 'Help articles',
    roles: ['ADMIN'],
    summary:
      'The help articles of the app in Bulgarian and English: write, edit, publish and unpublish.',
  },
  {
    id: 'system',
    path: '/system',
    label: 'System',
    roles: ['ADMIN'],
    summary: 'Version and commit of each service, and drift between them.',
  },
  {
    id: 'packs',
    path: '/rule-packs',
    label: 'Rule packs',
    roles: ['ADMIN'],
    summary:
      'Which rule pack versions the tax engine serves; publish a version or change its status (a second admin approves).',
  },
  {
    id: 'audit',
    path: '/audit',
    label: 'Audit',
    roles: ['ADMIN'],
    summary: 'What staff did: who, which permission, when. Ids and codes only.',
  },
];

export function canUse(roles: readonly string[], section: Section): boolean {
  return section.roles.some((role) => roles.includes(role));
}

export function sectionsFor(roles: readonly string[]): Section[] {
  return SECTIONS.filter((section) => canUse(roles, section));
}

export function isAdminUser(roles: readonly string[]): boolean {
  return roles.some((role) => (STAFF_ROLES as readonly string[]).includes(role));
}

/** Overview shows usage tiles only to roles the usage API accepts (ANALYST and ADMIN). */
export function canSeeUsage(roles: readonly string[]): boolean {
  return SECTIONS.some((section) => section.id === 'usage' && canUse(roles, section));
}
