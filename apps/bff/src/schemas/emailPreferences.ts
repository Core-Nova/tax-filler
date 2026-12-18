import { z } from 'zod';

/** One optional e-mail category switched on or off (U11); notification-service names the categories it knows. */
export const EmailPreferencesBody = z
  .object({
    settings: z
      .array(
        z.object({ category: z.string().regex(/^[a-z_]{1,32}$/), enabled: z.boolean() }).strict(),
      )
      .min(1)
      .max(8),
  })
  .strict();
