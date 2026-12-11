import type { FirmMe } from '@taxfiller/api-types';

/** The firm settings summary is for members who manage the firm (partners): the permission decides, not the role name. */
export function canSeeSettings(me: FirmMe): boolean {
  return me.permissions?.includes('firm.manage') ?? false;
}

/** Whether the member holds a permission; a token that lists none shows everything and lets the services decide. */
export function can(me: FirmMe, permission: string): boolean {
  return me.permissions === undefined || me.permissions.includes(permission);
}
