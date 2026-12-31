/** Exact money in whole cents over decimal texts: nothing here goes through a floating-point number. */

const DECIMAL = /^(-?)(\d*)(?:\.(\d*))?$/;

/** The text as a scaled whole number with `places` decimals (extra decimals are cut); 0 for what is no number. */
function scaled(text: string | undefined, places: number): bigint {
  const match = DECIMAL.exec(text?.trim().replace(',', '.') ?? '');
  if (!match) return 0n;
  const [, sign, whole = '', fraction = ''] = match;
  const value = BigInt(`${whole || '0'}${fraction.padEnd(places, '0').slice(0, places)}`);
  return sign === '-' ? -value : value;
}

export const toCents = (text: string | undefined): bigint => scaled(text, 2);

/** `-12.05` from -1205. */
export function fromCents(cents: bigint): string {
  const digits = String(cents < 0n ? -cents : cents).padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Half away from zero, the service's rounding of a line. */
function divide(value: bigint, by: bigint): bigint {
  const size = value < 0n ? -value : value;
  const rounded = (size * 2n + by) / (by * 2n);
  return value < 0n ? -rounded : rounded;
}

/** A line's net in cents: quantity (up to 3 decimals) times unit price (cents). */
export const netCents = (quantity: string, unitPrice: string): bigint =>
  divide(scaled(quantity, 3) * toCents(unitPrice), 1000n);

/** A net with its VAT, in cents (rate in percent with up to 2 decimals). */
export const grossCents = (net: bigint, vatRate: string): bigint =>
  net + divide(net * scaled(vatRate, 2), 10000n);
