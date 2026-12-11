import type { RecordEnvelope } from './types';

export interface ChatLine {
  id: string;
  body: string;
  /** Written by the contact (right side) or by the firm. */
  mine: boolean;
  sentAt: string;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** One chat bubble from a message record. */
export function lineOf(record: RecordEnvelope): ChatLine {
  const data = record.data;
  return {
    id: record.id,
    body: text(data.body),
    mine: data.authorKind === 'contact' || data.direction === 'in',
    sentAt: text(data.sentAt) || record.createdAt || '',
  };
}

/** The chat, oldest first (the BFF sends it that way; a sent message is added at the end). */
export function chatOf(records: RecordEnvelope[]): ChatLine[] {
  return records.map(lineOf);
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
