import { z } from 'zod';
import { uuid } from './formats.js';
import { AcceptedDocuments } from './legalAcceptance.js';

/** Statuses of an accountant profile (identity `AccountantStatus`). */
export const AccountantStatusQuery = z.object({
  status: z.enum(['pending', 'verified', 'rejected', 'suspended']).optional(),
});

/** Reasons staff may give on a reject or a suspend (identity `AccountantDecisionReason`, staff choices only). */
export const STAFF_REASONS = [
  'registration_not_found',
  'identity_mismatch',
  'not_an_accountant',
  'incomplete',
  'misconduct',
  'requested_by_user',
  'other',
] as const;

export const AccountantDecisionParams = z.object({
  userId: uuid(),
  decision: z.enum(['approve', 'reject', 'suspend']),
});

export const AccountantDecisionBody = z
  .object({ reason: z.enum(STAFF_REASONS).optional() })
  .strict();

/** What the person submits; identity trims and checks again. */
export const AccountantApplicationBody = z
  .object({
    displayName: z.string().trim().min(1).max(120),
    registrationNumber: z.string().trim().max(40).nullable().optional(),
    // V46: the accountant terms; identity asks for them while none is on record
    acceptances: AcceptedDocuments.optional(),
  })
  .strict();
