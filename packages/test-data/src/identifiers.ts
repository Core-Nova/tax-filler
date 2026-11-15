// Checksum rules for Bulgarian identifiers. Port of libs/validation/.../Identifiers.kt.
// Source: skills/tax-law/bg-identifiers-and-validation.

const EGN_WEIGHTS = [2, 4, 8, 5, 10, 9, 7, 3, 6];
const LNCH_WEIGHTS = [21, 19, 17, 13, 11, 9, 7, 3, 1];
const EIK_FIRST = [2, 7, 3, 5];
const EIK_SECOND = [4, 9, 5, 7];

const isDigits = (value: string): boolean => /^[0-9]*$/.test(value);

const digit = (value: string, index: number): number => Number(value[index]);

export function egnCheckDigit(firstNine: string): number {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += digit(firstNine, i) * (EGN_WEIGHTS[i] ?? 0);
  const rem = sum % 11;
  return rem === 10 ? 0 : rem;
}

/** Birth date encoded in the first six digits of an EGN, or null when the value is not ten digits or the date is impossible. */
export function egnBirthDate(value: string): Date | null {
  if (value.length !== 10 || !isDigits(value)) return null;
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
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, dd));
  // Date rolls impossible days over (30 February), so compare the parts back
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== dd
  ) {
    return null;
  }
  return date;
}

/** Valid EGN: a decodable birth date and a correct check digit. */
export function isValidEgn(value: string): boolean {
  return egnBirthDate(value) !== null && egnCheckDigit(value) === digit(value, 9);
}

/** True for male, false for female; the ninth digit is even for male. */
export function isMaleEgn(value: string): boolean {
  return digit(value, 8) % 2 === 0;
}

function lnchCheckDigit(firstNine: string): number {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += digit(firstNine, i) * (LNCH_WEIGHTS[i] ?? 0);
  return sum % 10;
}

/** Personal number of a foreigner (ЛНЧ). */
export function isValidLnch(value: string): boolean {
  if (value.length !== 10 || !isDigits(value)) return false;
  return lnchCheckDigit(value) === digit(value, 9);
}

export function eikCheck9(v: string): number {
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += digit(v, i) * (i + 1);
  let rem = sum % 11;
  if (rem === 10) {
    sum = 0;
    for (let i = 0; i < 8; i++) sum += digit(v, i) * (i + 3);
    rem = sum % 11;
  }
  return rem === 10 ? 0 : rem;
}

function eikCheck13(v: string): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) sum += digit(v, 8 + i) * (EIK_FIRST[i] ?? 0);
  let rem = sum % 11;
  if (rem === 10) {
    sum = 0;
    for (let i = 0; i < 4; i++) sum += digit(v, 8 + i) * (EIK_SECOND[i] ?? 0);
    rem = sum % 11;
  }
  return rem === 10 ? 0 : rem;
}

/** Company number (ЕИК / БУЛСТАТ): nine digits, or thirteen for a branch. */
export function isValidEik(value: string): boolean {
  if (!isDigits(value)) return false;
  switch (value.length) {
    case 9:
      return eikCheck9(value) === digit(value, 8);
    case 13:
      return eikCheck9(value) === digit(value, 8) && eikCheck13(value) === digit(value, 12);
    default:
      return false;
  }
}

/** Remainder of the ISO 13616 rearranged IBAN as a number mod 97, digit by digit (no BigInt needed). */
export function ibanMod97(v: string): number {
  const rearranged = v.slice(4) + v.slice(0, 4);
  let rem = 0;
  for (const c of rearranged) {
    if (c >= '0' && c <= '9') {
      rem = (rem * 10 + Number(c)) % 97;
    } else {
      // letters A..Z map to 10..35, two decimal digits
      rem = (rem * 100 + (c.charCodeAt(0) - 'A'.charCodeAt(0) + 10)) % 97;
    }
  }
  return rem;
}

/** Accepts spaces and lower case. */
export function normaliseIban(value: string): string {
  return value.replace(/ /g, '').toUpperCase();
}

/** Any IBAN with a valid shape and mod-97 checksum. */
export function isValidIban(value: string): boolean {
  const v = normaliseIban(value);
  return /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(v) && ibanMod97(v) === 1;
}

/** A Bulgarian IBAN: BG, four letters of bank code, six of branch, eight of account, valid checksum. */
export function isBulgarianIban(value: string): boolean {
  const v = normaliseIban(value);
  return /^BG[0-9]{2}[A-Z]{4}[0-9]{6}[A-Z0-9]{8}$/.test(v) && ibanMod97(v) === 1;
}
