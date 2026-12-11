import type { FirmMe } from '@taxfiller/api-types';

/** The firm settings summary is for members who manage the firm (partners): the permission decides, not the role name. */
export function canSeeSettings(me: FirmMe): boolean {
  return me.permissions?.includes('firm.manage') ?? false;
}
