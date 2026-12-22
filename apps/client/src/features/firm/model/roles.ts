import type { FirmRoleMatrix, RecordEnvelope } from '@taxfiller/api-types';
import type { CallNotice } from './callNotice';
import { FIRM_ROLES, teamProblemKey } from './team';

export type Coverage = 'all' | 'some' | 'none';

/** A change of a member's roles: what is added and what is taken away, in catalogue order. */
interface RoleChange {
  added: string[];
  removed: string[];
}

/** One permission group whose coverage the change moves, with the coverage before and after. */
export interface GroupEffect {
  key: string;
  label: string;
  before: Coverage;
  after: Coverage;
}

/** Roles in the order of the catalogue (the invite form's order); unknown keys keep their place at the end. */
export function orderedRoles(roles: readonly string[]): string[] {
  const known = FIRM_ROLES.filter((r) => roles.includes(r));
  const rest = roles.filter((r) => !(FIRM_ROLES as readonly string[]).includes(r));
  return [...known, ...new Set(rest)];
}

export function roleChange(current: readonly string[], next: readonly string[]): RoleChange {
  return {
    added: orderedRoles(next.filter((r) => !current.includes(r))),
    removed: orderedRoles(current.filter((r) => !next.includes(r))),
  };
}

/** What stops the review: no role chosen, or nothing changed. */
export function rolesProblem(
  current: readonly string[],
  next: readonly string[],
): 'empty' | 'unchanged' | null {
  if (next.length === 0) return 'empty';
  const change = roleChange(current, next);
  return change.added.length === 0 && change.removed.length === 0 ? 'unchanged' : null;
}

/** The merge patch of a role change: only the roles, so the team stays as it is. */
export function rolesBody(next: readonly string[]) {
  return { roles: orderedRoles(next) };
}

/** `all`, `some` or `none` of the group's permissions held by any of the roles. */
function coverageOf(matrix: FirmRoleMatrix, roles: readonly string[], group: string[]): Coverage {
  const held = new Set(
    matrix.roles.filter((r) => roles.includes(r.key)).flatMap((r) => r.permissions),
  );
  const count = group.filter((p) => held.has(p)).length;
  if (count === 0) return 'none';
  return count === group.length ? 'all' : 'some';
}

/** The permission groups the change moves (what the member gains or loses), in the matrix's order. */
export function groupEffects(
  matrix: FirmRoleMatrix,
  current: readonly string[],
  next: readonly string[],
): GroupEffect[] {
  return matrix.groups
    .map((g) => {
      const keys = g.permissions.map((p) => p.key);
      return {
        key: g.key,
        label: g.label,
        before: coverageOf(matrix, current, keys),
        after: coverageOf(matrix, next, keys),
      };
    })
    .filter((e) => e.before !== e.after);
}

/** Whether a permission is held by a role of the matrix (the expanded rows of a group). */
export function holds(matrix: FirmRoleMatrix, role: string, permission: string): boolean {
  return matrix.roles.find((r) => r.key === role)?.permissions.includes(permission) ?? false;
}

/** A member record the caller may change: the server lists `edit` only for a member with `firm.members.manage`. */
export function editable(record: RecordEnvelope | undefined): boolean {
  return record?.actions.some((a) => a.key === 'edit') ?? false;
}

/** The notice of a refused role change: the last partner, a role the server does not know, or the team lines. */
export function rolesNotice(problem: { status: number; code?: string }): CallNotice {
  if (problem.code === 'last_partner') return { key: 'firm.roles.lastPartner', reload: false };
  if (problem.code === 'role_unknown' || problem.code === 'validation_failed') {
    return { key: 'firm.roles.invalid', reload: false };
  }
  return { key: teamProblemKey(problem), reload: problem.status === 409 };
}

/** The role labels of the matrix for these roles, in catalogue order (a key the matrix lacks shows as itself). */
export function roleNames(matrix: FirmRoleMatrix, roles: readonly string[]): string {
  return orderedRoles(roles)
    .map((r) => matrix.roles.find((m) => m.key === r)?.label ?? r)
    .join(', ');
}
