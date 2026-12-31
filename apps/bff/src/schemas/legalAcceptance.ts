import { z } from 'zod';

/**
 * V46: the accountant terms and the data processing addendum, each at the version the person was shown. Only the shape is
 * checked here: identity-service decides which documents a party accepts and which version is in force, so its codes
 * (`terms_not_accepted`, `outdated_version`, `unknown_document`) reach the client.
 */
export const AcceptedDocuments = z
  .array(
    z.object({ document: z.string().min(1).max(40), version: z.string().min(1).max(40) }).strict(),
  )
  .max(5);

export const AcceptanceRequestBody = z.object({ acceptances: AcceptedDocuments.min(1) }).strict();
