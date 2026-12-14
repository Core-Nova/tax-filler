import { ApiError } from '../../../api/client';

/** The error code a failed upload or documents call is shown with (`errorText(code)` gives the words). */
export function codeOf(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  if (e instanceof Error && e.message === 'upload_failed') return 'upload_failed';
  return 'generic';
}
