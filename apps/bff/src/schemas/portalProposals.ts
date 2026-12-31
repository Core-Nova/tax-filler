import { z } from 'zod';

/** Bodies of the portal's proposal routes (AF32); practice-service validates the rest. */

const TextVersion = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$/);

const ConsumerTextConsent = z.object({ textVersion: TextVersion }).strict();

/** The tick, the name typed as the signature and the hash of the text the client read. */
export const AcceptProposalBody = z
  .object({
    consent: z.boolean(),
    signerName: z.string().trim().min(2).max(120),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    // V44, a private person: the information shown and the two early-start statements (practice wants both or neither)
    consumerInformationHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    expressRequest: ConsumerTextConsent.optional(),
    withdrawalAcknowledgement: ConsumerTextConsent.optional(),
  })
  .strict();

/** `WithdrawContractRequest`: the version of the statement shown and the name; the name is never logged. */
export const WithdrawContractBody = z
  .object({ statementVersion: TextVersion, consumerName: z.string().trim().min(1).max(120) })
  .strict();

/** Why the client declines. */
export const DeclineProposalBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
