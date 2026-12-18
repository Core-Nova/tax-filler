import { ApiError } from '../../../api/client';

/** The error code a failed upload or documents call is shown with (`errorText(code)` gives the words). */
export function codeOf(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  if (e instanceof Error && e.message === 'upload_failed') return 'upload_failed';
  return 'generic';
}

/** Failures a second try cannot mend: the file itself is wrong or gone (the person chooses another). */
export const NOT_RETRYABLE: ReadonlySet<string> = new Set([
  'unsupported_content_type',
  'file_too_large',
  'unreadable_file',
  'file_gone',
  'unsupported_file_type',
  'too_many_pages',
  'malware_detected',
  'polyglot_file',
  'active_content',
]);

/** True when the code names a refusal that "Try again" cannot change. */
export function isFinalCode(code: string | undefined): boolean {
  return code !== undefined && NOT_RETRYABLE.has(code);
}
