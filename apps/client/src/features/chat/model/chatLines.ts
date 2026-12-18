import type { RecordEnvelope } from '@taxfiller/api-types';
import type { QueuedMessage } from './chatOutbox';

/** Where a message of this device stands before the server has it: being sent, waiting for the connection, refused. */
export type Delivery = 'sending' | 'waiting' | 'failed';

/** Which side the screen is: a portal contact's or a firm member's. */
export type ChatSide = 'contact' | 'member';

export interface ChatLine {
  id: string;
  body: string;
  /** Written by this side (right side). */
  mine: boolean;
  sentAt: string;
  /** Only for a message still on this device (AF15). */
  delivery?: Delivery;
  /** The other side has read up to this message: shown under the latest such message of this side only. */
  seen?: boolean;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** One chat bubble from a message record, seen from [side]. */
export function lineOf(record: RecordEnvelope, side: ChatSide): ChatLine {
  const data = record.data;
  const byContact = data.authorKind === 'contact' || data.direction === 'in';
  return {
    id: record.id,
    body: text(data.body),
    mine: side === 'contact' ? byContact : !byContact,
    sentAt: text(data.sentAt) || record.createdAt || '',
  };
}

/** The bubbles of messages still on this device, after the server's: the one in flight `sending`, others waiting. */
export function queuedLines(queued: QueuedMessage[], inFlight: string | undefined): ChatLine[] {
  return queued.map((q) => ({
    id: q.localId,
    body: q.body,
    mine: true,
    sentAt: q.createdAt,
    delivery: q.failed ? 'failed' : q.localId === inFlight ? 'sending' : 'waiting',
  }));
}

/** Marks the latest message of this side that the other side has read ([readAt]); nothing when they never read. */
export function withSeen(lines: ChatLine[], readAt: string | null | undefined): ChatLine[] {
  const read = readAt ? Date.parse(readAt) : NaN;
  if (Number.isNaN(read)) return lines;
  let last = -1;
  lines.forEach((line, i) => {
    if (line.mine && !line.delivery && Date.parse(line.sentAt) <= read) last = i;
  });
  return lines.map((line, i) => (i === last ? { ...line, seen: true } : line));
}

/** The thread new messages go into: the one of the latest message, absent when the chat is empty. */
export function threadOf(records: RecordEnvelope[]): string | undefined {
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const id = records[i]?.data.threadId;
    if (typeof id === 'string') return id;
  }
  return undefined;
}

/** A draft that may be sent: not empty after trimming, within the contract's 5000 characters. */
export function sendable(draft: string): string | undefined {
  const body = draft.trim();
  return body !== '' && body.length <= 5000 ? body : undefined;
}
