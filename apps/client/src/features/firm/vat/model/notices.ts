import type { ApiErrorLike } from '../../accounting/model/apiError';
import { type CallNotice, noticeOf, type NoticeRules } from '../../accounting/model/notices';

/** Codes with a sentence of their own (`firm.vat.problem.<code>`). */
const KNOWN = [
  'already_filed',
  'approval_required',
  'audit_unavailable',
  'duplicate',
  'duplicate_entry',
  'engine_unavailable',
  'entries_changed',
  'file_too_large',
  'idempotency_conflict',
  'no_profile',
  'not_vat_registered',
  'period_incomplete',
  'practice_unavailable',
  'rate_limited',
  'record_locked',
  'return_blocked',
  'reviewer_must_differ',
  'transition_not_allowed',
  'vat_not_defined',
];

const FIELD_CODES = ['other_period', 'other_vat_number', 'invalid_row', 'too_long'];

const RULES: NoticeRules = {
  prefix: 'firm.vat.problem',
  known: KNOWN,
  fields: FIELD_CODES,
  lists: { period_incomplete: 'missing' },
};

/** The sentence of a refused VAT call. A code without one falls back to its status; nothing shows a raw code. */
export const vatNotice = (problem: ApiErrorLike): CallNotice => noticeOf(problem, RULES);
