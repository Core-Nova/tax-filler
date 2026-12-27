import type { ApiErrorLike } from './apiError';

/** What a refused accounting call leaves on screen: the sentence, the list behind it, and whether to read again. */
export interface VatNotice {
  key: string;
  reload: boolean;
  /** Copy keys or codes behind the refusal (what is missing before a close). */
  missing: string[];
}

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
const RELOAD = ['record_changed', 'entries_changed', 'transition_not_allowed', 'record_locked'];

const notice = (code: string, reload = false, missing: string[] = []): VatNotice => ({
  key: `firm.vat.problem.${code}`,
  reload,
  missing,
});

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** The sentence of a refused call. A code without one falls back to its status; nothing shows a raw code. */
export function vatNotice(problem: ApiErrorLike): VatNotice {
  const field = problem.errors.map((e) => e.code).find((code) => FIELD_CODES.includes(code));
  if (field) return notice(field);
  if (KNOWN.includes(problem.code)) {
    const missing = problem.code === 'period_incomplete' ? strings(problem.details.missing) : [];
    return notice(problem.code, RELOAD.includes(problem.code), missing);
  }
  if (problem.status === 409 || problem.status === 428) return notice('record_changed', true);
  if (problem.status === 403) return notice('forbidden');
  if (problem.status === 404) return notice('not_found');
  if (problem.status === 400 || problem.status === 422) return notice('invalid');
  return notice('failed');
}
