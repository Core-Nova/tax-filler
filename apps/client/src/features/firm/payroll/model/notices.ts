import type { ApiErrorLike } from '../../accounting/model/apiError';
import { type CallNotice, noticeOf, type NoticeRules } from '../../accounting/model/notices';

const RULES: NoticeRules = {
  prefix: 'firm.payroll.problem',
  known: [
    'already_filed',
    'approval_required',
    'audit_unavailable',
    'delete_in_use',
    'delete_not_allowed',
    'delete_was_closed',
    'duplicate',
    'engine_unavailable',
    'entries_changed',
    'idempotency_conflict',
    'payroll_blocked',
    'payroll_month_locked',
    'payroll_not_computed',
    'payroll_not_defined',
    'period_incomplete',
    'practice_unavailable',
    'record_changed',
    'record_locked',
    'reviewer_must_differ',
    'tax_year_not_supported',
    'transition_not_allowed',
  ],
  fields: [
    'after_start',
    'archived',
    'before_from',
    'before_month',
    'before_start',
    'duplicate_day',
    'fixed',
    'no_profile',
    'outside_contract',
    'overlaps',
    'too_long',
  ],
  lists: {
    period_incomplete: 'missing',
    payroll_blocked: 'findings',
    payroll_month_locked: 'months',
  },
};

const DELETE_REASONS = ['in_use', 'was_closed'];

/** A delete that is refused says why with a word of its own, not with a code. */
function withReason(problem: ApiErrorLike): ApiErrorLike {
  const { reason } = problem.details;
  if (problem.code !== 'delete_not_allowed' || typeof reason !== 'string') return problem;
  return DELETE_REASONS.includes(reason) ? { ...problem, code: `delete_${reason}` } : problem;
}

/** The sentence of a refused payroll call, with what is behind it; nothing shows a raw code. */
export const payrollNotice = (problem: ApiErrorLike): CallNotice =>
  noticeOf(withReason(problem), RULES);
