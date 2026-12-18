import { z } from 'zod';

/** Paging of "who saw my data": an opaque cursor from the previous page and a page size of 1 to 100. */
export const DataAccessQuery = z
  .object({
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const SessionParams = z.object({ id: z.string().min(1).max(200) });

/**
 * The password typed again to delete the account; identity checks it, the BFF only bounds its size. Left out only by an
 * account without a password, which confirmed with Google first (identity decides which proof the account needs).
 */
export const DeleteAccountBody = z
  .object({ password: z.string().min(1).max(128).optional() })
  .strict();

/** `POST /api/v1/account/reauthentication` (G17): the password typed again; identity checks it, the BFF only bounds its size. */
export const ReauthenticateBody = z.object({ password: z.string().min(1).max(128) }).strict();

/** `POST /api/v1/account/consents` (D15): a decision on one purpose; identity checks the purpose and the version. */
export const ConsentBody = z
  .object({
    purpose: z.string().regex(/^[a-z][a-z_]{0,39}$/),
    version: z.string().min(1).max(40),
    decision: z.enum(['given', 'withdrawn']),
  })
  .strict();
