import { z } from 'zod';

/**
 * Checks whose meaning changed between zod 3 and zod 4, kept as the BFF always had them: what a service once wrote or an
 * older app sends must still pass. `test/schemas` pins them.
 */

/** An id as the services write it: any 8-4-4-4-12 hex text. zod's own `uuid` refuses ids without an RFC 9562 version. */
export const uuid = () => z.guid();

const TIME_WITH_OFFSET = /^.{10}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;
const Day = z.iso.date();

/** A date and time with `Z` or an offset; the seconds and the colon of the offset may be left out. */
export const instant = () =>
  z
    .string()
    .regex(TIME_WITH_OFFSET)
    .refine((text) => Day.safeParse(text.slice(0, 10)).success);

/** A whole number without zod's own limit (2^53): the service that owns the field decides its range. */
export const wholeNumber = () => z.number().refine(Number.isInteger);

/** The same for a number sent as text (path, query, environment). */
export const wholeNumberText = () => z.coerce.number().refine(Number.isInteger);

/** Any JSON number, also one too large for a double (`1e999`, read as Infinity), which `z.number()` refuses. */
export const anyNumber = () =>
  z.custom<number>((value) => typeof value === 'number' && !Number.isNaN(value));

/** An address with a scheme, kept as written (zod's own `url` trims it and asks for `//` after `http:`). */
export const address = () => z.string().refine((text) => URL.canParse(text));

const PROTO = '__proto__';

/**
 * An object of checked keys and values. An own key `__proto__` is checked like every other key and never copied; zod
 * skips it without a check.
 */
export function mapOf<Value extends z.ZodType>(key: z.ZodString, value: Value) {
  return z
    .unknown()
    .refine((input) => {
      if (typeof input !== 'object' || input === null || !Object.hasOwn(input, PROTO)) return true;
      const own: unknown = Object.getOwnPropertyDescriptor(input, PROTO)?.value;
      return key.safeParse(PROTO).success && value.safeParse(own).success;
    })
    .pipe(z.record(key, value));
}
