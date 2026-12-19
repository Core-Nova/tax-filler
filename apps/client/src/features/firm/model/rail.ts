import type { FirmClientRail, FirmMe } from '@taxfiller/api-types';
import { can } from './more';

/** The quick actions of the rail, in the order shown (AF50). */
export type RailActionKey = 'mail' | 'meet' | 'task' | 'upload' | 'time' | 'invoice' | 'person';

export interface RailAction {
  key: RailActionKey;
  /** Copy key of the label. */
  label: string;
  /** The existing screen it opens, with the client named; null: it works on the client page itself. */
  href: string | null;
}

/** The permission each action needs; null: the screen it opens decides. A file goes into a client's folder with job.write (a firm role has no document.upload, that is the taxpayer's). */
const PERMISSION: Record<RailActionKey, string | null> = {
  mail: null,
  meet: 'meeting.write',
  task: 'job.write',
  upload: 'job.write',
  time: 'time.submit',
  invoice: 'invoice.issue',
  person: 'client.write',
};

const SCREEN: Record<Exclude<RailActionKey, 'person'>, string> = {
  mail: 'inbox',
  meet: 'calendar',
  task: 'pipelines',
  upload: 'documents',
  time: 'time',
  invoice: 'billing',
};

const ORDER: RailActionKey[] = ['mail', 'meet', 'task', 'upload', 'time', 'invoice', 'person'];

/** A former client's file is read-only: no quick action. */
export const isFormer = (status: string | undefined) => status === 'former';

/** The quick actions this member may use on this client; none for a former client. */
export function railActions(
  me: FirmMe,
  clientId: string,
  status: string | undefined,
): RailAction[] {
  if (isFormer(status)) return [];
  return ORDER.filter((key) => {
    const permission = PERMISSION[key];
    return permission === null || can(me, permission);
  }).map((key) => ({
    key,
    label: `firm.rail.action.${key}`,
    href: key === 'person' ? null : `/firm/${SCREEN[key]}?client=${encodeURIComponent(clientId)}`,
  }));
}

/** The header of the client page keeps at most this many buttons (the back link is not one). */
export const HEADER_BUTTON_LIMIT = 3;

export interface HeaderButton {
  key: 'message' | 'request';
  label: string;
  href: string;
  primary: boolean;
}

/** The header buttons: Message, and Request documents as the one primary; a former client has only Message. */
export function headerButtons(clientId: string, status: string | undefined): HeaderButton[] {
  const client = encodeURIComponent(clientId);
  const buttons: HeaderButton[] = [
    {
      key: 'message',
      label: 'firm.rail.header.message',
      href: `/firm/inbox?client=${client}`,
      primary: false,
    },
  ];
  if (!isFormer(status)) {
    buttons.push({
      key: 'request',
      label: 'firm.rail.header.request',
      href: `/firm/documents?client=${client}`,
      primary: true,
    });
  }
  return buttons.slice(0, HEADER_BUTTON_LIMIT);
}

/** An amount with its currency (`120.50 EUR`). */
export function moneyText(money: { amount: string; currency: string }): string {
  return `${money.amount} ${money.currency}`;
}

/** The names of the failed parts of a rail: each shows a dash and one "try again". */
export const hasPartial = (rail: FirmClientRail): boolean => (rail.partial?.length ?? 0) > 0;

export const isPartialPart = (rail: FirmClientRail, name: string): boolean =>
  rail.partial?.includes(name) ?? false;
