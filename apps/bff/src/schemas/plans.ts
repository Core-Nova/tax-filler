import { z } from 'zod';
import type { PlanPurchaseInput } from '../models/plans.js';

const VERSION = /^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$/;

const TextConsent = z.object({ textVersion: z.string().regex(VERSION) }).strict();

/**
 * `POST /api/v1/plan-purchases` (V14): the plan and, for an early start, both consents or neither. billing-service
 * decides which versions it knows (400 `unknown_version`) and which plans exist (400 `unknown_plan`).
 */
export const PlanPurchaseBody = z
  .object({
    planKey: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,59}$/),
    expressRequest: TextConsent.optional(),
    withdrawalAcknowledgement: TextConsent.optional(),
  })
  .strict()
  .refine((b) => (b.expressRequest === undefined) === (b.withdrawalAcknowledgement === undefined));

export const PlanWithdrawalBody = z
  .object({ statementVersion: z.string().regex(VERSION) })
  .strict();

export const PlanParams = z.object({ id: z.string().uuid() }).strict();

export const IdempotencyKeyHeader = z.string().uuid();

/** The checked body as billing's input (no key is set to `undefined`). */
export function purchaseInputOf(body: z.infer<typeof PlanPurchaseBody>): PlanPurchaseInput {
  return {
    planKey: body.planKey,
    ...(body.expressRequest ? { expressRequest: body.expressRequest } : {}),
    ...(body.withdrawalAcknowledgement
      ? { withdrawalAcknowledgement: body.withdrawalAcknowledgement }
      : {}),
  };
}
