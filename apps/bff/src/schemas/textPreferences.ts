import { z } from 'zod';

/** `PUT .../preferences/texts` (AF21): the Viber opt-in and/or the stop switch; at least one of them. */
export const TextSettingsBody = z
  .object({ viberOptIn: z.boolean().optional(), stopped: z.boolean().optional() })
  .strict()
  .refine((b) => b.viberOptIn !== undefined || b.stopped !== undefined);
