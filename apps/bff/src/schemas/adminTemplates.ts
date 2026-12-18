import { z } from 'zod';

/** A template key as the service names them (`verify_email`) and one of the two languages. */
export const TemplateParams = z
  .object({
    name: z.string().regex(/^[a-z0-9_]{1,64}$/),
    locale: z.enum(['bg', 'en']),
  })
  .strict();

/** The audit list: filters are ids and catalogue keys, `cursor` is opaque, `limit` 1 to 100. */
export const StaffActionsQuery = z
  .object({
    staffId: z.string().min(1).max(100).optional(),
    permission: z
      .string()
      .max(100)
      .regex(/^[a-zA-Z.]+$/)
      .optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
