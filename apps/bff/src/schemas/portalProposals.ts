import { z } from 'zod';

/** Bodies of the portal's proposal routes (AF32); practice-service validates the rest. */

/** The tick, the name typed as the signature and the hash of the text the client read. */
export const AcceptProposalBody = z
  .object({
    consent: z.boolean(),
    signerName: z.string().trim().min(2).max(120),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

/** Why the client declines. */
export const DeclineProposalBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
