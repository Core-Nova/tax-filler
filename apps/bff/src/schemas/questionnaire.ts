import { z } from 'zod';
import { uuid } from './formats.js';

const Uuid = uuid();
const Year = z.coerce.number().int().min(2020).max(2100);

/** A question key as filing-service takes it (`?at=` and the answer path). */
export const QuestionKey = z.string().regex(/^\w{1,40}$/);

/** `client` (when the contact has several client groups) and the tax `year` (absent: her newest). */
export const QuestionnaireQuery = z.object({ client: Uuid.optional(), year: Year.optional() });

/** The interview also takes `at`; a value that is not a plausible key is dropped, not an error. */
export const InterviewQuery = QuestionnaireQuery.extend({ at: z.string().optional() });

/** Starting: the year, and the country when she names one (sent in capitals). Nothing else. */
export const StartBody = z
  .object({
    year: z.number().int().min(2020).max(2100),
    country: z
      .string()
      .regex(/^[A-Za-z]{2}$/)
      .transform((c) => c.toUpperCase())
      .optional(),
  })
  .strict();

export const AnswerParams = z.object({ key: QuestionKey });

/** The answer body: `value` must be present (its type is the question's; filing and the engine check it). */
export const AnswerBody = z.object({ value: z.unknown() }).refine((b) => 'value' in b);

export const ClientParams = z.object({ id: Uuid });
