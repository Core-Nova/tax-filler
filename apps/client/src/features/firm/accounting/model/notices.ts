import type { ApiErrorLike } from './apiError';

/** What a refused accounting call leaves on screen: the sentence, the list behind it, and whether to read again. */
export interface CallNotice {
  key: string;
  /** Values of the sentence, such as the number of an account that is missing. */
  values?: Record<string, string>;
  reload: boolean;
  /** Codes behind the refusal (what is missing before a close); the workspace says them in words. */
  missing: string[];
}

export interface NoticeRules {
  /** The sentences are `<prefix>.<code>` in the copy. */
  prefix: string;
  /** Codes with a sentence of their own. */
  known: readonly string[];
  /** Codes of a refused field with a sentence of their own. */
  fields: readonly string[];
  /** Codes whose refusal lists what is behind it, and the member of the problem that holds the list. */
  lists: Readonly<Record<string, string>>;
}

const RELOAD = ['record_changed', 'entries_changed', 'transition_not_allowed', 'record_locked'];

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** The code of the sentence for a refusal without one of its own, by its status. */
function codeOfStatus(status: number): string {
  if (status === 409 || status === 428) return 'record_changed';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  return status === 400 || status === 422 ? 'invalid' : 'failed';
}

/** The sentence of a refused call. A code without one falls back to its status; nothing shows a raw code. */
export function noticeOf(problem: ApiErrorLike, rules: NoticeRules): CallNotice {
  const field = problem.errors.map((e) => e.code).find((code) => rules.fields.includes(code));
  if (field) return { key: `${rules.prefix}.${field}`, reload: false, missing: [] };
  const code = rules.known.includes(problem.code) ? problem.code : codeOfStatus(problem.status);
  const list = rules.lists[code];
  return {
    key: `${rules.prefix}.${code}`,
    reload: RELOAD.includes(code),
    missing: list ? strings(problem.details[list]) : [],
  };
}
