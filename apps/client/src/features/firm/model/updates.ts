import type { NotificationInbox } from '@taxfiller/api-types';

type NotificationInboxItem = NotificationInbox['items'][number];

/** The search parameter that carries the open Updates sheet: `updates=<all|team|clients>` (AF45). */
export const UPDATES_PARAM = 'updates';

export const UPDATE_TABS = ['all', 'team', 'clients'] as const;
export type UpdateTab = (typeof UPDATE_TABS)[number];

/** Event-key prefixes that are about the firm's clients (the portal, their documents, their bookings and bills). */
const CLIENT_PREFIXES = ['portal.', 'document.', 'client.', 'meeting.', 'booking.', 'invoice.'];
/** Event-key prefixes that are about the team (mentions, reviews, cover, assignments). */
const TEAM_PREFIXES = [
  'conversation.',
  'job.',
  'task.',
  'review.',
  'handback.',
  'hand_back.',
  'firm.',
];

/** The tab an update belongs to besides All; events of neither kind (security, account) are in All only. */
export function updateKind(eventKey: string): 'team' | 'clients' | null {
  if (CLIENT_PREFIXES.some((p) => eventKey.startsWith(p))) return 'clients';
  if (TEAM_PREFIXES.some((p) => eventKey.startsWith(p))) return 'team';
  return null;
}

/** The updates of one tab, in the order the server gave them (newest first). */
export function updatesOf(items: NotificationInboxItem[], tab: UpdateTab): NotificationInboxItem[] {
  return tab === 'all' ? items : items.filter((n) => updateKind(n.eventKey) === tab);
}

export const isUnread = (n: NotificationInboxItem): boolean => !n.readAt;

export const unreadCount = (items: NotificationInboxItem[]): number =>
  items.filter(isUnread).length;

/** The tab an `updates` parameter names; null when the sheet is not asked for. A wrong value opens the first tab. */
export function parseUpdates(value: string | string[] | undefined): UpdateTab | null {
  const text = Array.isArray(value) ? value[0] : value;
  if (text === undefined || text === '') return null;
  return (UPDATE_TABS as readonly string[]).includes(text) ? (text as UpdateTab) : 'all';
}

/** The address of a list with the Updates sheet open. */
export function updatesHref(pathname: string, tab: UpdateTab = 'all'): string {
  return `${pathname}?${UPDATES_PARAM}=${tab}`;
}
