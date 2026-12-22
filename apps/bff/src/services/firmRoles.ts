import { FIRM_ROLES, type FirmRoleName, type Permission } from '@taxfiller/authz';
import {
  GROUP_COPY,
  OTHER_GROUP,
  PERMISSION_COPY,
  PERMISSION_GROUPS,
  ROLE_COPY,
  type GroupCoverage,
  type RoleMatrix,
} from '../models/firmRoles.js';
import type { Language } from '../models/records.js';
import { permissionsOf } from './firmAccount.js';

type Group = RoleMatrix['groups'][number];

const ROLE_NAMES = Object.keys(FIRM_ROLES) as FirmRoleName[];

/** Every permission some firm role holds, in catalogue order of the roles. */
function firmPermissions(): Permission[] {
  const all = new Set<Permission>();
  for (const role of ROLE_NAMES) {
    for (const p of FIRM_ROLES[role].permissions) all.add(p);
  }
  return [...all];
}

/** The groups of the matrix: the named ones, then `other` for permissions none of them gathers (when there are). */
function groupsOf(language: Language): { key: string; permissions: Permission[]; label: string }[] {
  const named = new Set(PERMISSION_GROUPS.flatMap((g) => g.permissions));
  const rest = firmPermissions().filter((p) => !named.has(p));
  const groups = PERMISSION_GROUPS.map((g) => ({ key: g.key, permissions: [...g.permissions] }));
  if (rest.length > 0) groups.push({ key: OTHER_GROUP, permissions: rest });
  return groups.map((g) => ({ ...g, label: GROUP_COPY[g.key]?.[language] ?? g.key }));
}

/** `all`, `some` or `none` of the group's permissions held. */
export function coverage(held: readonly string[], group: readonly string[]): GroupCoverage {
  const count = group.filter((p) => held.includes(p)).length;
  if (count === 0) return 'none';
  return count === group.length ? 'all' : 'some';
}

/**
 * The roles screen's read model (2026-12-22): each firm role of the catalogue with the permission groups it covers.
 * Built from `@taxfiller/authz` alone; [callerRoles] (token `ws_roles`) only decides `canChange`, a hint for the
 * client: identity-service decides the change itself.
 */
export function roleMatrix(callerRoles: readonly string[], language: Language): RoleMatrix {
  const groups = groupsOf(language);
  const outGroups: Group[] = groups.map((g) => ({
    key: g.key,
    label: g.label,
    permissions: g.permissions.map((p) => ({ key: p, label: PERMISSION_COPY[p]?.[language] ?? p })),
  }));
  const roles = ROLE_NAMES.map((role) => {
    const held = FIRM_ROLES[role].permissions;
    return {
      key: role,
      label: ROLE_COPY[role].label[language],
      description: ROLE_COPY[role].description[language],
      permissions: [...held],
      coverage: Object.fromEntries(groups.map((g) => [g.key, coverage(held, g.permissions)])),
    };
  });
  const canChange = permissionsOf([...callerRoles]).includes('firm.members.manage');
  return { canChange, roles, groups: outGroups };
}
