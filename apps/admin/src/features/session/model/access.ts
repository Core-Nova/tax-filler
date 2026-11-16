export type AdminRole = 'ADMIN' | 'SUPPORT' | 'ANALYST';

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
    comingIn: 'X14',
    summary: 'Switch features on or off, set a rollout percentage, allow lists and roles.',
  },
  {
    id: 'users',
    path: '/users',
    label: 'Users',
    roles: ['ADMIN', 'SUPPORT'],
    comingIn: 'X16',
    summary: 'Find a user by email, lock, unlock, resend verification, sign out everywhere.',
  },
  {
    id: 'usage',
    path: '/usage',
    label: 'Usage',
    roles: ['ADMIN', 'ANALYST'],
    comingIn: 'X15',
    summary: 'Usage numbers without personal data.',
  },
  {
    id: 'reports',
    path: '/reports',
    label: 'Reports',
    roles: ['ADMIN', 'ANALYST'],
    comingIn: 'X17',
    summary: 'Aggregated reports.',
  },
  {
    id: 'email',
    path: '/email',
    label: 'Email',
    roles: ['ADMIN'],
    comingIn: 'X17',
    summary: 'Email templates and delivery.',
  },
  {
    id: 'system',
    path: '/system',
    label: 'System',
    roles: ['ADMIN'],
    comingIn: 'X18',
    summary: 'Service health and versions.',
  },
  {
    id: 'audit',
    path: '/audit',
    label: 'Audit',
    roles: ['ADMIN'],
    comingIn: 'X18',
    summary: 'Who changed what.',
  },
];

export function canUse(roles: readonly string[], section: Section): boolean {
  return section.roles.some((role) => roles.includes(role));
}

export function sectionsFor(roles: readonly string[]): Section[] {
  return SECTIONS.filter((section) => canUse(roles, section));
}

export function isAdminUser(roles: readonly string[]): boolean {
  return roles.some((role) => role === 'ADMIN' || role === 'SUPPORT' || role === 'ANALYST');
}
