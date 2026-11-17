/**
 * Shape checks that run before a save: the personal number and the Bulgarian IBAN. They only
 * save a round trip; the server decides (and checks the same again). Same rules as
 * packages/test-data identifiers.
 */
const EGN_WEIGHTS = [2, 4, 8, 5, 10, 9, 7, 3, 6];

const digits = (v: string) => /^[0-9]+$/.test(v);

function birthDateOk(value: string): boolean {
  const yy = Number(value.slice(0, 2));
  const mm = Number(value.slice(2, 4));
  const dd = Number(value.slice(4, 6));
  const offset = mm >= 41 ? 2000 : mm >= 21 ? 1800 : 1900;
  const month = mm - (offset === 2000 ? 40 : offset === 1800 ? 20 : 0);
  if (month < 1 || month > 12) return false;
  const date = new Date(Date.UTC(offset + yy, month - 1, dd));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === dd;
}

/** Ten digits, a real birth date and the right check digit. */
export function isValidEgn(value: string): boolean {
  if (value.length !== 10 || !digits(value) || !birthDateOk(value)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(value[i]) * (EGN_WEIGHTS[i] ?? 0);
  const rem = sum % 11;
  return (rem === 10 ? 0 : rem) === Number(value[9]);
}

export function normaliseIban(value: string): string {
  return value.replace(/\s/g, '').toUpperCase();
}

function mod97(v: string): number {
  const rearranged = v.slice(4) + v.slice(0, 4);
  let rem = 0;
  for (const c of rearranged) {
    rem =
      c >= '0' && c <= '9' ? (rem * 10 + Number(c)) % 97 : (rem * 100 + c.charCodeAt(0) - 55) % 97;
  }
  return rem;
}

export function isValidIban(value: string): boolean {
  const v = normaliseIban(value);
  return /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(v) && mod97(v) === 1;
}

export function isBulgarianIban(value: string): boolean {
  const v = normaliseIban(value);
  return /^BG[0-9]{2}[A-Z]{4}[0-9]{6}[A-Z0-9]{8}$/.test(v) && mod97(v) === 1;
}
