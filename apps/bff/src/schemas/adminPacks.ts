import { z } from 'zod';

/** An instant with an offset, or null (no date). */
const Instant = z.string().datetime({ offset: true }).nullable().optional();

/** Base64 of a zip of at most 768 KiB (tax-engine checks the zip itself). */
const MAX_BUNDLE_CHARS = Math.ceil((768 * 1024) / 3) * 4;

export const PublishReleasedBody = z
  .object({
    country: z.string().regex(/^[A-Za-z]{2}$/),
    taxYear: z.number().int().min(2000).max(2100),
    packVersion: z
      .string()
      .min(1)
      .max(40)
      .regex(/^[A-Za-z0-9_.-]+$/),
    opensAt: Instant,
    closesAt: Instant,
  })
  .strict();

export const PublishUploadBody = z
  .object({
    bundle: z
      .string()
      .min(1)
      .max(MAX_BUNDLE_CHARS)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    opensAt: Instant,
    closesAt: Instant,
  })
  .strict();

export const PackStatusBody = z
  .object({
    status: z.enum(['draft', 'open', 'closed', 'retired']),
    opensAt: Instant,
    closesAt: Instant,
  })
  .strict();

export const PackIdParam = z.object({ packId: z.string().uuid() });

export const PackDecisionParams = z.object({
  changeId: z.string().uuid(),
  decision: z.enum(['approve', 'reject']),
});

/** Body limit of the upload route: the base64 bundle and a little JSON around it. */
export const UPLOAD_BODY_LIMIT = MAX_BUNDLE_CHARS + 4096;
