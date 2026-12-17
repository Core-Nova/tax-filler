import { z } from 'zod';

/** Money is a string with at most two decimals; a JSON number is refused (binary floating point). */
const money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);

/** `EstimateInput` of tax-engine.yaml. Unknown fields are refused rather than passed on. */
export const EstimateBody = z
  .object({
    taxYear: z.number().int().min(2000).max(2100),
    /** ISO 3166-1 alpha-2 (CY05); left out means BG at tax-engine. Sent in capitals. */
    country: z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .transform((c) => c.toUpperCase())
      .optional(),
    employmentTaxable: money.optional(),
    employmentTaxWithheld: money.optional(),
    freelanceGross: money.optional(),
    rentGross: money.optional(),
    rentTaxPaid: money.optional(),
    children: z.number().int().min(0).max(20).optional(),
    otherReliefs: money.optional(),
  })
  .strict();

export type EstimateRequest = z.infer<typeof EstimateBody>;
