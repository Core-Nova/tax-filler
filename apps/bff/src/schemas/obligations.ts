import { z } from 'zod';
import { mapOf } from './formats.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** One value of an answer: `yes`, an option or an ISO date. tax-engine checks it against the question. */
const value = z.string().min(1).max(60);

/** The country and tax year of the address, as the pack registry spells them. */
export const ObligationsPath = z.object({
  country: z.string().regex(/^[A-Z]{2}$/),
  year: z
    .string()
    .regex(/^\d{4}$/)
    .transform(Number),
});

/**
 * `PersonObligationsRequest` of tax-engine.yaml. Only the shape is checked: which questions exist and which options they
 * have is the rule pack's. Unknown fields are refused rather than passed on.
 */
export const ObligationsBody = z
  .object({
    asOf: isoDate,
    answers: mapOf(
      z.string().regex(/^[a-z][a-z0-9_]{0,59}$/),
      z.union([value, z.array(value).max(40)]),
    ).refine((answers) => Object.keys(answers).length <= 100),
  })
  .strict();

export type ObligationsRequest = z.infer<typeof ObligationsBody>;
