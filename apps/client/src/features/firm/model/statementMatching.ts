import type { StatementMatch } from '@taxfiller/api-types';
import type { PanelProblem } from '../../records';
import type { CallNotice } from '../hooks/useRecordCalls';

/** The matches a person still decides: proposed and unclear ones. */
export const isOpenMatch = (m: Pick<StatementMatch, 'status'>) =>
  m.status === 'proposed' || m.status === 'ambiguous';

/**
 * The invoice a confirm sends: none for a proposed match (billing takes its own invoice), the chosen candidate for an
 * unclear one; undefined `chosen` for an unclear match means it cannot be confirmed yet.
 */
export function confirmTarget(
  match: Pick<StatementMatch, 'status'>,
  chosen: string | undefined,
): { ok: boolean; invoiceId?: string } {
  if (match.status === 'ambiguous') return chosen ? { ok: true, invoiceId: chosen } : { ok: false };
  return { ok: match.status === 'proposed' };
}

const noticeOf = (key: string): NonNullable<CallNotice> => ({
  key,
  reload: key === 'firm.match.conflict',
});

/** The line a refused call becomes (billing's problems come back unchanged through the BFF). */
export function matchNotice(problem: PanelProblem): NonNullable<CallNotice> {
  if (problem.status === 404) return noticeOf('firm.match.off');
  if (problem.status === 403) return noticeOf('firm.match.forbidden');
  if (problem.status === 503 && problem.code === 'document_unavailable')
    return noticeOf('firm.match.documentUnavailable');
  if (problem.status === 409) return noticeOf('firm.match.conflict');
  if (problem.status === 422 && problem.code === 'overpayment')
    return noticeOf('firm.match.overpayment');
  if (problem.status === 400) return noticeOf('firm.match.chooseInvoice');
  return noticeOf('firm.guard.failed');
}
