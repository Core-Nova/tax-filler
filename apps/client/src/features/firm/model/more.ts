import type { FirmMe } from '@taxfiller/api-types';

/** The firm settings summary is for members who manage the firm (partners): the permission decides, not the role name. */
export function canSeeSettings(me: FirmMe): boolean {
  return me.permissions?.includes('firm.manage') ?? false;
}

/** Whether the member holds a permission; a token that lists none shows everything and lets the services decide. */
export function can(me: FirmMe, permission: string): boolean {
  return me.permissions === undefined || me.permissions.includes(permission);
}

/** The record screens of the records pack and the permission each needs (the route is `/firm/<key>`). */
const RECORD_SCREENS: [string, string | null][] = [
  ['documents', 'client.read'],
  ['aml', 'aml.read'],
  ['intake', 'client.read'],
  ['leads', 'client.read'],
  ['billing', 'invoice.read'],
  ['time', null],
  ['nra', 'job.read'],
  ['templates', null],
  ['template-library', null],
  ['recurring', 'job.read'],
  ['penalties', 'job.read'],
  ['notifications', null],
  ['access-log', 'audit.read.firm'],
  ['workflows', null],
];

/** The screens of the records pack this member may open, in menu order. */
export function recordLinks(me: FirmMe): string[] {
  return RECORD_SCREENS.filter(([, permission]) => permission === null || can(me, permission)).map(
    ([key]) => key,
  );
}
