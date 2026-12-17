/**
 * One error type for every failed call: `ApiError` (client.ts) carries the HTTP status and the problem's `code`. This
 * file turns whatever was thrown into that type and the code into the person's text (`errorText`, which maps the code
 * through `i18n/errorMessages.ts` and `messages.ts`; a code with no text reads as the generic one).
 */
import { ApiError } from '../client';

/** The status given to something thrown that was not an `ApiError`: not a server answer, never repeated. */
export const UNKNOWN_STATUS = -1;

/** The error as an `ApiError`; anything else becomes code `generic`. */
export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError(UNKNOWN_STATUS, 'generic');
}

/** The problem code to show (`network` for no connection, `generic` for anything unknown). */
export function errorCodeOf(error: unknown): string {
  return toApiError(error).code;
}

/** True when the answer was this HTTP status, whatever its code. */
export function hasStatus(error: unknown, ...statuses: number[]): boolean {
  return statuses.includes(toApiError(error).status);
}

/** The text for an error, in the language of `errorText` (from `useI18n()`); an unknown code reads as the generic text. */
export function errorMessageOf(errorText: (code: string) => string, error: unknown): string {
  return errorText(errorCodeOf(error));
}
