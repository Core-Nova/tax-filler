import type { Checklist, ChecklistItem, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { isoDay } from '../../../i18n/dates';

/** The review moves of a job, by action key (work-service): the order of the buttons. */
export const REVIEW_MOVES = [
  'toreview',
  'approve',
  'sendback',
  'request-approval',
  'file',
] as const;
export type ReviewMove = (typeof REVIEW_MOVES)[number];

export interface ReviewAction {
  key: ReviewMove;
  action: RecordAction;
}

/** The review moves the job offers right now (the server decides which: a filed job offers none). */
export function reviewActions(job: RecordEnvelope): ReviewAction[] {
  return REVIEW_MOVES.flatMap((key) => {
    const action = job.actions.find((a) => a.key === key && a.kind === 'transition');
    return action ? [{ key, action }] : [];
  });
}

/** The moves that ask for something typed: a note when sending back, the NRA number when filing. */
export function asksForNote(key: ReviewMove): boolean {
  return key === 'sendback';
}

export function asksForFiling(key: ReviewMove): boolean {
  return key === 'file';
}

/** `{nraNumber, filedAt}` of the filing move, or the field that is wrong. `filedAt` is an ISO moment with offset. */
export function filingInput(
  nraNumber: string,
  day: string,
  now: Date,
): { ok: true; input: Record<string, string> } | { ok: false; field: 'nraNumber' | 'filedAt' } {
  const number = nraNumber.trim();
  if (number === '') return { ok: false, field: 'nraNumber' };
  const date = day.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    return { ok: false, field: 'filedAt' };
  }
  const filedAt = date === isoDay(now) ? now.toISOString() : `${date}T12:00:00.000Z`;
  return { ok: true, input: { nraNumber: number, filedAt } };
}

/** The input of a send-back: the note, left out when empty (it is optional). */
export function sendBackInput(note: string): Record<string, string> {
  const text = note.trim();
  return text === '' ? {} : { comment: text };
}

/** The checklist with item `index` ticked or unticked. */
export function toggled(items: ChecklistItem[], index: number): ChecklistItem[] {
  return items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));
}

/** `{done, total}` of a checklist. */
export function progress(items: ChecklistItem[]): { done: number; total: number } {
  return { done: items.filter((item) => item.done).length, total: items.length };
}

/** True when the checklist cannot be changed (a filed job locks it). */
export function checklistLocked(checklist: Checklist): boolean {
  return checklist.lock !== null && checklist.lock !== undefined;
}

export interface MemberName {
  id: string;
  name: string;
}

/** The members of the firm as names to mention: the user id (what services store) and a display name. */
export function memberNames(
  members: RecordEnvelope[],
  fallback: (n: number) => string,
): MemberName[] {
  return members.map((member, index) => {
    const data = member.data as { userId?: string; displayName?: string; name?: string };
    return {
      id: data.userId ?? member.id,
      name: data.displayName ?? data.name ?? fallback(index + 1),
    };
  });
}

/** `@Name` appended to the text being written (with a space before it when needed). */
export function withMention(body: string, name: string): string {
  const separator = body === '' || /\s$/.test(body) ? '' : ' ';
  return `${body}${separator}@${name} `;
}

/** The ids of the members whose `@Name` is still in the text: what the service gets as `mentions`. */
export function mentionedIds(body: string, members: MemberName[]): string[] {
  return members.filter((m) => body.includes(`@${m.name}`)).map((m) => m.id);
}

/** The reference of a job's comment thread (`work:job:<id>`). */
export function jobRef(jobId: string): string {
  return `work:job:${jobId}`;
}
