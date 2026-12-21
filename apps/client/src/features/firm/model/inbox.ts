import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { addDays, isoDay, mondayOf } from '../../../i18n/dates';

/** The reference of the internal notes of a triage item: its comment thread in conversation-service. */
export function itemRef(itemId: string): string {
  return `conversation:triage-item:${itemId}`;
}

function partOf(parts: Intl.DateTimeFormatPart[], type: string): number {
  return Number(parts.find((p) => p.type === type)?.value);
}

/** The offset of Europe/Sofia from UTC, in minutes, at a moment (summer time follows the date, never a fixed +2). */
function sofiaOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const local = Date.UTC(
    partOf(parts, 'year'),
    partOf(parts, 'month') - 1,
    partOf(parts, 'day'),
    partOf(parts, 'hour'),
    partOf(parts, 'minute'),
  );
  return Math.round((local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** 08:00 in Europe/Sofia on a `YYYY-MM-DD`, as an ISO moment in UTC (what the snooze takes). */
export function sofiaMorning(day: string): string {
  const guess = new Date(`${day}T08:00:00Z`);
  const offset = sofiaOffsetMinutes(guess);
  return new Date(guess.getTime() - offset * 60_000).toISOString();
}

export type SnoozeChoice = 'tomorrow' | 'three-days' | 'monday';
export const SNOOZE_CHOICES: SnoozeChoice[] = ['tomorrow', 'three-days', 'monday'];

/** The day a preset snoozes to: tomorrow, in three days, or the next Monday after today. */
export function snoozeDay(choice: SnoozeChoice, now: Date): string {
  const today = isoDay(now);
  if (choice === 'tomorrow') return addDays(today, 1);
  if (choice === 'three-days') return addDays(today, 3);
  return addDays(mondayOf(today), 7);
}

/** A custom date as the snooze moment, or null when it is no date or not after today. */
export function snoozeFromDate(day: string, now: Date): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (Number.isNaN(new Date(`${day}T00:00:00Z`).getTime())) return null;
  return day > isoDay(now) ? sofiaMorning(day) : null;
}

/** A canned reply for a client: `{{client}}` (the firm's placeholder) and `{client.name}` become the name; others stay. */
export function fillCanned(body: string, clientName: string | undefined): string {
  if (!clientName) return body;
  return body.replace(/\{\{\s*client\s*\}\}/g, clientName).replace(/\{client\.name\}/g, clientName);
}

/** What the tools of the inbox read of an item: when its first reply is due and whether that time has passed. */
export interface ItemClock {
  due: string | undefined;
  overdue: boolean;
  replied: boolean;
}

export function clockOf(item: RecordEnvelope): ItemClock {
  const data = item.data as Record<string, unknown>;
  return {
    due: typeof data.firstReplyDueAt === 'string' ? data.firstReplyDueAt : undefined,
    overdue: data.overdue === true,
    replied: typeof data.firstReplyAt === 'string',
  };
}

/** The chat or e-mail thread of an item, or undefined. */
export function threadOf(item: RecordEnvelope): string | undefined {
  const id = (item.data as Record<string, unknown>).threadId;
  return typeof id === 'string' ? id : undefined;
}

/** Whether the item is filed to a client group (a reply needs one). */
export function isFiled(item: RecordEnvelope): boolean {
  return typeof (item.data as Record<string, unknown>).clientId === 'string';
}

/** Whether the server offers this command on the item now. */
export function offers(item: RecordEnvelope, key: string): RecordAction | undefined {
  return item.lock ? undefined : item.actions.find((a) => a.key === key);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route parameter that is one id (a UUID), or undefined: a malformed or repeated value is no filter. */
export function idParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && UUID.test(value) ? value : undefined;
}

/** What the inbox address names: a client to filter by and a conversation thread to open. */
export interface InboxFocus {
  // explicit `undefined`: a part that is cleared is passed as undefined (exactOptionalPropertyTypes)
  // eslint-disable-next-line sonarjs/no-redundant-optional
  client?: string | undefined;
  // eslint-disable-next-line sonarjs/no-redundant-optional
  thread?: string | undefined;
}

/** The inbox address for a focus (`/firm/inbox`, then `?thread=` and `?client=` when set). */
export function inboxHref(focus: InboxFocus): string {
  const params = new URLSearchParams();
  if (focus.thread) params.set('thread', focus.thread);
  if (focus.client) params.set('client', focus.client);
  const query = params.toString();
  return query ? `/firm/inbox?${query}` : '/firm/inbox';
}
