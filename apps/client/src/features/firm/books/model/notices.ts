import type { ApiErrorLike } from '../../accounting/model/apiError';
import type { CallNotice } from '../../accounting/model/notices';

/** Codes with a sentence of their own (`firm.books.problem.<code>`). */
const KNOWN = [
  'account_has_balance',
  'approval_required',
  'audit_unavailable',
  'books_checked',
  'books_closed',
  'duplicate',
  'engine_unavailable',
  'entries_changed',
  'entry_reversed',
  'entry_settled',
  'in_use',
  'idempotency_key_reused',
  'journal_entry_posted',
  'later_period_closed',
  'matched',
  'not_a_statement',
  'nothing_to_post',
  'period_incomplete',
  'posting_account_missing',
  'practice_unavailable',
  'rate_limited',
  'record_changed',
  'record_locked',
  'reviewer_must_differ',
  'statement_accounts_differ',
  'statement_empty',
  'statement_not_reviewed',
  'statement_other_company',
  'transition_not_allowed',
  'was_closed',
];

/** Codes of a refused field with a sentence of their own. */
const FIELDS = [
  'before_acquired',
  'before_entry',
  'by_transition',
  'differs_from_parent',
  'duplicate',
  'in_use',
  'matched',
  'more_than_movement',
  'no_profile',
  'not_a_bank_account',
  'not_open',
  'one_side',
  'other_currency',
  'too_long',
  'too_many',
  'unbalanced',
];

const RELOAD = [
  'books_checked',
  'books_closed',
  'entries_changed',
  'entry_reversed',
  'journal_entry_posted',
  'record_changed',
  'record_locked',
  'transition_not_allowed',
];

const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function codeOfStatus(status: number): string {
  if (status === 409 || status === 428) return 'record_changed';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  return status === 400 || status === 422 ? 'invalid' : 'failed';
}

/** A lock and a refused delete say why with a word of their own; the plain code stands when it is an unknown one. */
function codeOf({ code, details, status }: ApiErrorLike): string {
  const reason = code === 'record_locked' ? textOf(details.lockReason) : textOf(details.reason);
  const special = code === 'record_locked' || code === 'delete_not_allowed';
  if (special && KNOWN.includes(reason)) return reason;
  return KNOWN.includes(code) ? code : codeOfStatus(status);
}

/** The sentence of a refused call. A code without one falls back to its status; nothing shows a raw code. */
export function bookNotice(problem: ApiErrorLike): CallNotice {
  const field = problem.errors.map((e) => e.code).find((code) => FIELDS.includes(code));
  const code = field ?? codeOf(problem);
  return {
    key: `firm.books.problem.${code}`,
    values: { account: textOf(problem.details.account) },
    reload: field === undefined && RELOAD.includes(code),
    missing: code === 'period_incomplete' ? strings(problem.details.missing) : [],
  };
}
