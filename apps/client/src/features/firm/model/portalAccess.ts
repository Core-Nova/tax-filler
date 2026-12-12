import type { PracticeApi, RecordEnvelope } from '@taxfiller/api-types';
import type { PanelProblem } from '../../records';
import type { CallNotice } from '../hooks/useRecordCalls';

type AccessData = PracticeApi.components['schemas']['PortalAccessData'];

/** What a contact may do in the portal besides reading and writing to the firm. */
export const PORTAL_RIGHTS = ['sign', 'pay', 'upload', 'approve'] as const;
export type PortalRight = (typeof PORTAL_RIGHTS)[number];

export type AccessStatus = 'invited' | 'active' | 'removed';

const dataOf = (record: RecordEnvelope): Partial<AccessData> => record.data as Partial<AccessData>;

/** The portal access of one contact of the client group, if the firm prepared one (there is at most one). */
export function accessOf(
  accesses: readonly RecordEnvelope[],
  contactId: string,
): RecordEnvelope | undefined {
  return accesses.find((a) => dataOf(a).contactId === contactId);
}

/** The status of an access; an unknown key is shown as `invited` (the safe, not-yet-open reading). */
export function statusOf(record: RecordEnvelope): AccessStatus {
  const key = record.status.key;
  return key === 'active' || key === 'removed' ? key : 'invited';
}

/** The rights an access holds, in the fixed order of the screen; unknown keys are dropped. */
export function rightsOf(record: RecordEnvelope): PortalRight[] {
  const held = dataOf(record).rights ?? [];
  return PORTAL_RIGHTS.filter((r) => held.includes(r));
}

/** Whether an invitation mail was sent for this access (the record keeps its id until it is accepted). */
export const wasInvited = (record: RecordEnvelope): boolean => Boolean(dataOf(record).invitationId);

/** The day the contact was invited, when there is one to show: a sent invitation, or an access that was opened. */
export function invitedOn(record: RecordEnvelope): string | undefined {
  const at = dataOf(record).invitedAt;
  if (!at) return undefined;
  return wasInvited(record) || statusOf(record) !== 'invited' ? at : undefined;
}

/** The server offers `invite` only to a member with `client.write` while the access is `invited`. */
export const canInvite = (record: RecordEnvelope): boolean =>
  record.actions.some((a) => a.key === 'invite');

/** The move that ends an access (`remove`) or brings a removed one back to invited (`reinvite`), if the server offers it. */
export const moveOf = (record: RecordEnvelope, key: 'remove' | 'reinvite') =>
  record.actions.find((a) => a.kind === 'transition' && a.key === key);

/** The body that prepares an access for a contact; no entity list means every company and person of the group. */
export function accessBody(clientId: string, contactId: string, rights: readonly PortalRight[]) {
  return { clientId, contactId, rights: PORTAL_RIGHTS.filter((r) => rights.includes(r)) };
}

/** The rights with one switched on or off. */
export function toggledRight(rights: readonly PortalRight[], right: PortalRight): PortalRight[] {
  return PORTAL_RIGHTS.filter((r) => (r === right ? !rights.includes(r) : rights.includes(r)));
}

/**
 * The line shown for a refused call on the portal access: no address (400), the sign-in service down (503
 * `identity_unavailable`, nothing was sent), a changed record (409, 428: reload), a missing permission.
 */
export function portalNotice(problem: PanelProblem): NonNullable<CallNotice> {
  if (problem.status === 503) return { key: 'firm.portal.identityDown', reload: false };
  if (problem.status === 400 || problem.status === 422) {
    return { key: 'firm.portal.noAddress', reload: false };
  }
  if (problem.status === 409 || problem.status === 428) {
    return { key: 'firm.portal.conflict', reload: true };
  }
  return {
    key: problem.status === 403 ? 'firm.guard.forbidden' : 'firm.guard.failed',
    reload: false,
  };
}
