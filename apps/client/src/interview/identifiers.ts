/**
 * Checksum rules for the Bulgarian identifiers of the IDENTIFIER question type: EGN, LNCH, EIK.
 * They only save a round trip; the server checks the same again. Same rules as
 * libs/validation (Identifiers.kt) and packages/test-data; source: skills/tax-law/bg-identifiers-and-validation.
 * Nothing here logs or stores a value.
 */
export type IdentifierKind = 'EGN' | 'LNCH' | 'EIK';

export const IDENTIFIER_KINDS: readonly IdentifierKind[] = ['EGN', 'LNCH', 'EIK'];

const EGN_WEIGHTS = [2, 4, 8, 5, 10, 9, 7, 3, 6];
const LNCH_WEIGHTS = [21, 19, 17, 13, 11, 9, 7, 3, 1];
const EIK_FIRST = [2, 7, 3, 5];
const EIK_SECOND = [4, 9, 5, 7];

const isDigits = (value: string): boolean => /^[0-9]+$/.test(value);
const digit = (value: string, index: number): number => Number(value[index]);

function weighted(value: string, weights: number[], from = 0): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += digit(value, from + i) * (weights[i] ?? 0);
  return sum;
}

export function egnCheckDigit(firstNine: string): number {
  const rem = weighted(firstNine, EGN_WEIGHTS) % 11;
  return rem === 10 ? 0 : rem;
}

export function lnchCheckDigit(firstNine: string): number {
  return weighted(firstNine, LNCH_WEIGHTS) % 10;
}

/** Month of the encoded birth date: +20 for 1800 to 1899, +40 for 2000 to 2099. */
function birthDateOk(value: string): boolean {
  const yy = Number(value.slice(0, 2));
  const mm = Number(value.slice(2, 4));
  const dd = Number(value.slice(4, 6));
  let year: number;
  let month: number;
  if (mm >= 1 && mm <= 12) {
    year = 1900 + yy;
    month = mm;
  } else if (mm >= 21 && mm <= 32) {
    year = 1800 + yy;
    month = mm - 20;
  } else if (mm >= 41 && mm <= 52) {
    year = 2000 + yy;
    month = mm - 40;
  } else {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, dd));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === dd;
}

/** Ten digits, a real encoded birth date and the right check digit. */
export function isValidEgn(value: string): boolean {
  return (
    value.length === 10 &&
    isDigits(value) &&
    birthDateOk(value) &&
    egnCheckDigit(value) === digit(value, 9)
  );
}

/** Ten digits and the right check digit (no birth date in an LNCH). */
export function isValidLnch(value: string): boolean {
  return value.length === 10 && isDigits(value) && lnchCheckDigit(value) === digit(value, 9);
}

export function eikCheck9(value: string): number {
  let rem = weighted(value, [1, 2, 3, 4, 5, 6, 7, 8]) % 11;
  if (rem === 10) rem = weighted(value, [3, 4, 5, 6, 7, 8, 9, 10]) % 11;
  return rem === 10 ? 0 : rem;
}

function eikCheck13(value: string): number {
  let rem = weighted(value, EIK_FIRST, 8) % 11;
  if (rem === 10) rem = weighted(value, EIK_SECOND, 8) % 11;
  return rem === 10 ? 0 : rem;
}

/** Nine digits, or thirteen for a branch (the first nine must be valid as well). */
export function isValidEik(value: string): boolean {
  if (!isDigits(value)) return false;
  if (value.length === 9) return eikCheck9(value) === digit(value, 8);
  if (value.length === 13) {
    return eikCheck9(value) === digit(value, 8) && eikCheck13(value) === digit(value, 12);
  }
  return false;
}

const CHECKS: Record<IdentifierKind, (value: string) => boolean> = {
  EGN: isValidEgn,
  LNCH: isValidLnch,
  EIK: isValidEik,
};

const LENGTHS: Record<IdentifierKind, number[]> = { EGN: [10], LNCH: [10], EIK: [9, 13] };

/** The kinds a question allows; unknown names are dropped, none left means all three. */
export function allowedKinds(kinds: readonly string[] | undefined): IdentifierKind[] {
  const known = IDENTIFIER_KINDS.filter((k) => kinds?.includes(k));
  return known.length > 0 ? known : [...IDENTIFIER_KINDS];
}

/** The longest number any allowed kind can have: the input's maximum length. */
export function maxIdentifierLength(kinds: readonly IdentifierKind[]): number {
  return Math.max(...kinds.flatMap((k) => LENGTHS[k]));
}

export type IdentifierCheck = { ok: string } | { error: string };

/**
 * Checks digits typed by the user against the allowed kinds. Errors: `required`,
 * `identifier_digits_only`, `identifier_length` (no allowed kind has this length) and
 * `identifier_checksum` (the length fits but the number is not a valid one).
 */
export function checkIdentifier(raw: string, kinds: readonly IdentifierKind[]): IdentifierCheck {
  const value = raw.replace(/\s/g, '');
  if (value === '') return { error: 'required' };
  if (!isDigits(value)) return { error: 'identifier_digits_only' };
  const fitting = kinds.filter((k) => LENGTHS[k].includes(value.length));
  if (fitting.length === 0) return { error: 'identifier_length' };
  return fitting.some((k) => CHECKS[k](value)) ? { ok: value } : { error: 'identifier_checksum' };
}
