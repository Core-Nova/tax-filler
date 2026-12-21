import { z } from 'zod';

const uuid = z.string().uuid();

/** A page of a staff list: `cursor` is opaque, `limit` 1 to 100. */
export const RefundPageQuery = z
  .object({
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const AccountParams = z.object({ accountId: uuid }).strict();

export const PurchaseParams = z.object({ accountId: uuid, id: uuid }).strict();

/** The payment's reference as billing-service takes it: letters, digits and `.-_`, at most 64, no spaces. */
export const RefundPaymentBody = z
  .object({ reference: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/) })
  .strict();
