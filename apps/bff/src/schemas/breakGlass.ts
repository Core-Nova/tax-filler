import { z } from 'zod';
import { uuid } from './formats.js';

/** Why support needs the data: identity's closed list (`BreakGlassReason`), never free text. */
export const BREAK_GLASS_REASONS = [
  'user_request',
  'incident',
  'data_correction',
  'legal_request',
] as const;

/** The request: the user's account id, a reason code and the support ticket reference (no personal data). */
export const BreakGlassRequestBody = z
  .object({
    userId: uuid(),
    reason: z.enum(BREAK_GLASS_REASONS),
    ticket: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9._#-]+$/),
  })
  .strict();

export const BreakGlassIdParam = z.object({ id: uuid() });

export const BreakGlassDecisionParams = z.object({
  id: uuid(),
  decision: z.enum(['approve', 'reject']),
});

export const BreakGlassCaseParams = z.object({ id: uuid(), caseId: uuid() });
