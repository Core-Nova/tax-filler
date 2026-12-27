import { z } from 'zod';

/** Money is a string with at most two decimals, never negative; a JSON number is refused (binary floating point). */
const money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);

const Income = z
  .object({
    kind: z.string().regex(/^\w{1,20}$/),
    amount: money,
    payerWithholds: z.boolean().optional(),
    withheld: money.nullish(),
    ref: z
      .string()
      .regex(/^[A-Za-z0-9-]{1,40}$/)
      .nullish(),
  })
  .strict();

const Quarter = z
  .object({
    quarter: z.number().int().min(1).max(4),
    incomes: z.array(Income).max(500).optional(),
    contributions: money.nullish(),
    paid: money.optional(),
  })
  .strict();

/**
 * `AdvanceTaxInput` of tax-engine.yaml. Only the shape is checked: which kinds of income there are and what the amounts mean is
 * the rule pack's. Unknown fields are refused rather than passed on.
 */
export const AdvanceTaxBody = z.object({ quarters: z.array(Quarter).min(1).max(4) }).strict();

export type AdvanceTaxRequest = z.infer<typeof AdvanceTaxBody>;
