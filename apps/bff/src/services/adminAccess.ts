import { type Permission, ROLES, type RoleName } from '@taxfiller/authz';

/** Roles of the admin panel: the catalogue's staff roles. ADMIN may do everything; the others see only their area. */
export const ADMIN_ROLES: readonly RoleName[] = (Object.keys(ROLES) as RoleName[]).filter(
  (role) => ROLES[role].kind === 'staff',
);

export type AdminArea =
  | 'flags'
  | 'users'
  | 'users.roles'
  | 'usage'
  | 'system'
  | 'packs'
  | 'templates'
  | 'audit'
  | 'help'
  | 'support'
  | 'refunds'
  | 'erasures';

/** The staff roles whose catalogue bundle holds [permission] (areas that map to exactly one permission). */
const holdersOf = (permission: Permission): readonly RoleName[] =>
  ADMIN_ROLES.filter((role) => (ROLES[role].permissions as readonly string[]).includes(permission));

/** Which roles may use which area; one table, so the UI, the BFF and the tests agree. */
const AREA_ROLES: Record<AdminArea, readonly RoleName[]> = {
  flags: ['ADMIN'],
  users: ['ADMIN', 'SUPPORT'],
  'users.roles': ['ADMIN'],
  usage: ['ADMIN', 'ANALYST'],
  system: ['ADMIN'],
  packs: ['ADMIN'],
  templates: ['ADMIN'],
  audit: ['ADMIN'],
  help: holdersOf('help.articles.write'),
  support: holdersOf('support.inbox'),
  refunds: holdersOf('plans.refunds'),
  erasures: holdersOf('admin.users.read'),
};

export function mayUse(roles: readonly string[], area: AdminArea): boolean {
  return roles.some((role) => (AREA_ROLES[area] as readonly string[]).includes(role));
}

export function isAdminUser(roles: readonly string[]): boolean {
  return roles.some((role) => (ADMIN_ROLES as readonly string[]).includes(role));
}
