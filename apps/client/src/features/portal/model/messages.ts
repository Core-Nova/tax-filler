import { lineOf as chatLineOf, type ChatLine } from '../../chat/model/chatLines';
import type { RecordEnvelope } from './types';

export type { ChatLine };
export { sendable, threadOf } from '../../chat/model/chatLines';

/** One chat bubble from a message record, as the portal contact sees it. */
export function lineOf(record: RecordEnvelope): ChatLine {
  return chatLineOf(record, 'contact');
}

/** The chat, oldest first (the BFF sends it that way; a sent message is added at the end). */
export function chatOf(records: RecordEnvelope[]): ChatLine[] {
  return records.map(lineOf);
}
