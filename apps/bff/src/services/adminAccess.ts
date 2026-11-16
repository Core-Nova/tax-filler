/** Roles of the admin panel. ADMIN may do everything; the others see only their area. */
export const ADMIN_ROLES = ['ADMIN', 'SUPPORT', 'ANALYST'] as const;

export type AdminArea = 'flags' | 'users' | 'users.roles' | 'usage';

/** Which roles may use which area; one table, so the UI, the BFF and the tests agree. */
const AREA_ROLES: Record<AdminArea, readonly string[]> = {
  flags: ['ADMIN'],
  users: ['ADMIN', 'SUPPORT'],
  'users.roles': ['ADMIN'],
  usage: ['ADMIN', 'ANALYST'],
};

export function mayUse(roles: readonly string[], area: AdminArea): boolean {
  return roles.some((role) => AREA_ROLES[area].includes(role));
}

export function isAdminUser(roles: readonly string[]): boolean {
  return roles.some((role) => (ADMIN_ROLES as readonly string[]).includes(role));
}
