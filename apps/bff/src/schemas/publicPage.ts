import { z } from 'zod';
import { uuid } from './formats.js';
import { SLUG_PATTERN } from '../models/publicPage.js';

export const SlugParams = z.object({ slug: z.string().regex(SLUG_PATTERN) });

export const FirmIdParams = z.object({ firmId: uuid() });

/** The sign-up form of a firm's page: the terms must be ticked; the news tick is optional. Nothing else. */
export const SignUpBody = z
  .object({
    email: z.email().max(254),
    password: z.string().min(1).max(128),
    displayName: z.string().trim().min(1).max(200),
    acceptTerms: z.literal(true),
    newsConsent: z.boolean().optional(),
  })
  .strict();

/** Joining from the page when signed in: only the optional news tick. */
export const JoinBody = z.object({ newsConsent: z.boolean().optional() }).strict();
