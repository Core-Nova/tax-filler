import { z } from 'zod';
import { uuid } from './formats.js';

const Uuid = uuid();
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const LineParams = z.object({ id: Uuid, itemId: Uuid });

/** `client` when she has more than one client group; `year` of her return (absent: her newest). */
export const ReturnQuery = z.object({
  client: Uuid.optional(),
  year: z.coerce.number().int().min(2020).max(2100).optional(),
});

/** "I don't have this", with an optional note for the firm. */
export const DontHaveBody = z.object({ note: z.string().trim().max(500).optional() }).strict();

/** "Not available yet until": the day (work-service checks it is after today and at most 12 months ahead). */
export const LaterBody = z.object({ until: Day }).strict();

/** "Ask about this" and a question about the return: the message text. */
export const AskBody = z.object({ body: z.string().trim().min(1).max(5000) }).strict();

/** Her own note of the day she paid. */
export const PaidBody = z.object({ paidOn: Day }).strict();

/** The firm's rejection of a sent file: why, and an optional note shown to the client. */
export const RejectBody = z
  .object({
    code: z.enum(['unreadable', 'wrong_document', 'wrong_year', 'incomplete', 'other']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
