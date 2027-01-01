import { z } from 'zod';
import { instant, uuid } from './formats.js';

const Uuid = uuid();

/** `client` when the contact has more than one client group; `year` of her questionnaire (absent: her newest). */
export const JourneyQuery = z.object({
  client: Uuid.optional(),
  year: z.coerce.number().int().min(2020).max(2100).optional(),
});

export const ClientOnlyQuery = z.object({ client: Uuid.optional() });

export const PoaParams = z.object({ id: Uuid });

/** `ApprovePoaRequest` without the address hash (the BFF adds it): she ticked, typed her name, and read this text. */
export const PoaApproveBody = z
  .object({
    consent: z.literal(true),
    signerName: z.string().trim().min(2).max(120),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

export const NewsConsentBody = z.object({ decision: z.enum(['given', 'withdrawn']) }).strict();

/** One page of the sent list: `limit` 1 to 100, `before` the `at` of the last item seen. */
export const NoticesQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  before: instant().optional(),
});
