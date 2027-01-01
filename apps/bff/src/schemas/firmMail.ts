import { z } from 'zod';
import { uuid } from './formats.js';

/** `PUT /mail-settings` (AF14): the firm address on our domain, the sender name, the mailbox and an optional own domain. */
export const FirmMailSettingsBody = z
  .object({
    localPart: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/),
    displayName: z.string().trim().min(1).max(80),
    mailboxId: uuid().nullable().optional(),
    customDomain: z
      .string()
      .max(253)
      .regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
      .nullable()
      .optional(),
    customLocalPart: z
      .string()
      .regex(/^[a-z0-9._-]{1,64}$/)
      .nullable()
      .optional(),
  })
  .strict();
