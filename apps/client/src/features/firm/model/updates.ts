import type { NotificationInbox } from '@taxfiller/api-types';
import { openableType } from '../../../api/openableTypes';
import { resolveLink } from '../../links/model/deepLink';
import { recordHref } from './recordSheet';

/** The tab a notice names itself (from the notification catalogue): `all` is All only; an older server sends none. */
export type NoticeAudience = 'team' | 'clients' | 'all';

export type NotificationInboxItem = NotificationInbox['items'][number];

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

/**
 * The tab an event key belongs to besides All, guessed from its prefix; events of neither kind (security, account) are
 * in All only. Only the fallback for a notice that names no audience (a server older than AF45's catalogue field).
 */
export function updateKind(eventKey: string): 'team' | 'clients' | null {
  if (CLIENT_PREFIXES.some((p) => eventKey.startsWith(p))) return 'clients';
  if (TEAM_PREFIXES.some((p) => eventKey.startsWith(p))) return 'team';
  return null;
}

/** The tab of a notice besides All: the audience the server names (`all`: none), else the guess from its event key. */
export function noticeAudience(n: NotificationInboxItem): 'team' | 'clients' | null {
  if (n.audience === 'team' || n.audience === 'clients') return n.audience;
  if (n.audience === 'all') return null;
  return updateKind(n.eventKey);
}

/** The updates of one tab, in the order the server gave them (newest first). */
export function updatesOf(items: NotificationInboxItem[], tab: UpdateTab): NotificationInboxItem[] {
  return tab === 'all' ? items : items.filter((n) => noticeAudience(n) === tab);
}

/** Where a notice leads: a record (its sheet or full screen) or a firm screen. */
export type NoticeTarget =
  { kind: 'record'; type: string; id: string } | { kind: 'route'; href: string };

/** Firm screens a catalogue link names that the deep link resolver does not know (each is a route file of the firm area). */
const SCREEN_PATHS = new Set(['/firm/registers', '/firm/calendar']);
const RECORD_ROUTE = /^\/firm\/record\/([^/]+)\/([^/]+)$/;
/** Notice paths whose id is a record the phone opens, though the deep link resolver sends them to a list. */
const RECORD_PATHS: Record<string, string> = { invoices: 'invoices', aml: 'aml-files' };

function recordPathTarget(path: string): NoticeTarget | null {
  const [first, area, id, ...rest] = path.split('?')[0]?.split('/').filter(Boolean) ?? [];
  const type = area ? RECORD_PATHS[area] : undefined;
  if (first !== 'firm' || !area || !type || !id || rest.length > 0 || !openableType(type))
    return null;
  return resolveLink(`/firm/${area}/${id}`) ? { kind: 'record', type, id } : null;
}

/**
 * The record or screen a notice is about, from the app path it already carries (a notice holds ids only, never content).
 * Null when the path names no firm record or screen, or only the firm home (what a notice falls back to when its ids are
 * missing): such a notice is not tappable.
 */
export function noticeTarget(n: Pick<NotificationInboxItem, 'path'>): NoticeTarget | null {
  // only an app path: never an address elsewhere, whatever the server sent
  if (!n.path.startsWith('/') || n.path.startsWith('//')) return null;
  const byRecord = recordPathTarget(n.path);
  if (byRecord) return byRecord;
  if (SCREEN_PATHS.has(n.path)) return { kind: 'route', href: n.path };
  const route = resolveLink(n.path);
  if (!route || route === '/firm' || !route.startsWith('/firm/')) return null;
  const record = RECORD_ROUTE.exec(route);
  return record?.[1] && record[2]
    ? { kind: 'record', type: record[1], id: record[2] }
    : { kind: 'route', href: route };
}

/** The address that opens a target: a record in the wide frame is a sheet over `pathname`, else its own screen. */
export function targetHref(target: NoticeTarget, framed: boolean, pathname: string): string {
  return target.kind === 'record'
    ? recordHref(framed, pathname, target.type, target.id)
    : target.href;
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
