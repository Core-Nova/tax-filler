import type { MessageKey } from '../../../i18n/messages';
import type { Review } from '../../finish/model/types';

/** The longest note the BFF takes (`send-back`, bff.yaml). */
export const NOTE_MAX = 500;

/** What the client may do with a return the accountant sent. */
export type ApprovalMode = 'decide' | 'notWaiting' | 'actingNote';

/**
 * Only the client in person approves or sends back (filing-service refuses anyone else), so an accountant acting for
 * the client sees an explanation instead of the buttons. The return must be waiting for the client.
 */
export function approvalMode(review: Pick<Review, 'case'>, acting: boolean): ApprovalMode {
  if (review.case.status !== 'awaiting_client_approval') return 'notWaiting';
  return acting ? 'actingNote' : 'decide';
}

/** What is wrong with the note to the accountant, as a message key; null when it can be sent. */
export function noteProblem(note: string): MessageKey | null {
  const text = note.trim();
  if (text.length === 0) return 'approval.sendBack.error.empty';
  if (text.length > NOTE_MAX) return 'approval.sendBack.error.long';
  return null;
}
