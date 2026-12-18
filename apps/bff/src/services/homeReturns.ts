import type { CaseSummary, HomeView } from '../models/finish.js';
import type { HomeFacts } from './homeStages.js';

type ReturnState = NonNullable<HomeView['returns']>[number];
type Reason = ReturnState['reason'];

/** A reason with a number, only when there is something to count. */
const counted = (code: 'documents_missing' | 'details_missing', count: number): Reason | null =>
  count > 0 ? { code, count } : null;

const countOf = (f: HomeFacts, kind: 'DOCUMENT' | 'DETAIL') =>
  f.missing.filter((m) => m.kind === kind).length;

/**
 * Why the latest return is still being worked on, from what Home already read: questions open, then documents,
 * then details, then nothing left but the review. Null for any other status.
 */
function openReasonOf(f: HomeFacts): Reason {
  if (f.case.statusNote) return { code: 'sent_back' };
  if (!f.interview.done) return { code: 'questions_open' };
  return (
    counted('documents_missing', countOf(f, 'DOCUMENT')) ??
    counted('details_missing', countOf(f, 'DETAIL')) ?? { code: 'ready_to_review' }
  );
}

/** The reason of a return from its status alone (a return Home did not read further). */
function statusReason(c: CaseSummary): Reason {
  switch (c.status) {
    case 'in_progress':
      return { code: c.statusNote ? 'sent_back' : 'in_progress' };
    case 'ready_for_review':
      return { code: 'review_pending' };
    case 'prepared':
      return { code: 'prepared_waiting' };
    case 'awaiting_client_approval':
      return { code: 'awaiting_approval' };
    case 'approved':
      return { code: 'approved_to_file' };
    case 'filed':
      return { code: 'filed' };
    case 'abandoned':
      return { code: 'abandoned' };
  }
}

/**
 * Status and reason of each of the person's own returns (a correction belongs to its original). Only the return
 * Home read in detail (`facts`) can say what is open; no amount and no text leaves here (G16).
 */
export function returnsOf(cases: CaseSummary[], facts: HomeFacts | null): ReturnState[] {
  return cases
    .filter((c) => c.kind !== 'corrective')
    .map((c) => ({
      caseId: c.id,
      status: c.status,
      reason:
        facts && facts.case.id === c.id && c.status === 'in_progress'
          ? openReasonOf(facts)
          : statusReason(c),
    }));
}
