/** The phone number and its texts (AF21): what the person types, what is shown, and the waits. */

/** What the app needs of the answers of `/api/v1/account/phone` (the generated contract holds the full shape). */
export interface PhoneStatus {
  number: string | null;
  verified: boolean;
  verifiedAt: string | null;
  codeExpiresAt: string | null;
}

/** What the screen shows for the number: none yet, a number waiting for its code, or a verified one. */
export type PhoneStage = 'none' | 'pending' | 'verified';

export function stageOf(status: PhoneStatus): PhoneStage {
  if (!status.number) return 'none';
  return status.verified ? 'verified' : 'pending';
}

/** Spaces, dashes, dots and brackets people type between digit groups. */
const SEPARATORS = /[\s\-.()]/g;
const E164 = /^\+[1-9][0-9]{6,14}$/;

/**
 * The number as the BFF takes it (`+` and 7 to 15 digits), or undefined when what was typed is not an international
 * number. `00` in front of the country code counts as `+`. A national number (`0888 ...`) is not guessed at: the
 * country is not known here.
 */
export function normalisePhone(input: string): string | undefined {
  const compact = input.replace(SEPARATORS, '');
  const international = compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
  return E164.test(international) ? international : undefined;
}

/** True for exactly the 6 digits identity texts. */
export const isCode = (value: string): boolean => /^[0-9]{6}$/.test(value);

/** The 6 digits out of what was typed or pasted (spaces and dashes dropped, more than 6 digits cut). */
export const codeOf = (value: string): string => value.replace(/\D/g, '').slice(0, 6);

/** The last digits of the number, for the spoken name of the masked number. */
export const lastDigits = (number: string): string => number.slice(-3);

/** The number with its middle hidden: the country code and the last three digits stay. */
export function maskPhone(number: string): string {
  if (number.length <= 8) return `••• ${lastDigits(number)}`;
  return `${number.slice(0, 4)} ••• ••• ${lastDigits(number)}`;
}

/** The seconds from [now] (ms) until [iso], never below 0; 0 for a time that is not one. */
export function secondsUntil(iso: string | undefined, now: number): number {
  if (!iso) return 0;
  const at = Date.parse(iso);
  return Number.isNaN(at) ? 0 : Math.max(0, Math.ceil((at - now) / 1000));
}

/** Identity asks for a code at most once a minute; used when a refusal does not say when. */
export const DEFAULT_WAIT_MS = 60_000;

/** The error codes that have their own text under `phone.error.*`; anything else reads through `errorText`. */
export const PHONE_ERRORS = [
  'invalid_phone',
  'same_phone',
  'too_many_requests',
  'invalid_code',
  'too_many_attempts',
  'no_pending_phone',
  'owner_in_person_required',
  'no_phone',
  'address_unavailable',
] as const;

export type PhoneErrorCode = (typeof PHONE_ERRORS)[number];

export const isPhoneError = (code: string): code is PhoneErrorCode =>
  (PHONE_ERRORS as readonly string[]).includes(code);
