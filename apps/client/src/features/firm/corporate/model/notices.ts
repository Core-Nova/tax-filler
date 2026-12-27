import type { ApiErrorLike } from '../../accounting/model/apiError';
import { type CallNotice, noticeOf, type NoticeRules } from '../../accounting/model/notices';

const RULES: NoticeRules = {
  prefix: 'firm.corp.problem',
  known: [
    'approval_required',
    'audit_unavailable',
    'corporate_not_defined',
    'delete_not_allowed',
    'duplicate',
    'engine_unavailable',
    'idempotency_conflict',
    'no_profile',
    'period_incomplete',
    'practice_unavailable',
    'previous_year_open',
    'record_locked',
    'return_blocked',
    'reviewer_must_differ',
    'tax_year_not_supported',
    'transition_not_allowed',
  ],
  fields: ['twice', 'no_profile', 'too_long'],
  lists: { period_incomplete: 'missing' },
};

/** The same asset, loss or difference entered twice is a field problem and not a year that is open already. */
const withTwice = (problem: ApiErrorLike): ApiErrorLike => ({
  ...problem,
  errors: problem.errors.map((e) => (e.code === 'duplicate' ? { ...e, code: 'twice' } : e)),
});

/** The sentence of a refused call on a tax year. A code without one falls back to its status; no raw code is shown. */
export const corporateNotice = (problem: ApiErrorLike): CallNotice =>
  noticeOf(withTwice(problem), RULES);
