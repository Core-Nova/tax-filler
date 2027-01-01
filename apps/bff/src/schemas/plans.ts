import { z } from 'zod';
import { uuid } from './formats.js';
import type { PlanPurchaseInput, PlanWithdrawalInput } from '../models/plans.js';

const VERSION = /^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$/;

const TextConsent = z.object({ textVersion: z.string().regex(VERSION) }).strict();

/**
 * `POST /api/v1/plan-purchases` (V14): the plan and, for an early start, both consents or neither. billing-service
 * decides which versions it knows (400 `unknown_version`) and which plans exist (400 `unknown_plan`); `termsVersion` (V31)
 * is the version of the plan's terms the person was shown (another than the plan's: 409 `plan_terms_changed`).
 */
export const PlanPurchaseBody = z
  .object({
    planKey: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,59}$/),
    termsVersion: z.string().regex(VERSION).optional(),
    expressRequest: TextConsent.optional(),
    withdrawalAcknowledgement: TextConsent.optional(),
    /** V42: the return a one-return plan is for; billing says `required` or `not_allowed` by the plan's type. */
    taxYear: z.number().int().min(2000).max(2100).optional(),
    country: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
  })
  .strict()
  .refine((b) => (b.expressRequest === undefined) === (b.withdrawalAcknowledgement === undefined));

/** The name in a withdrawal statement, as billing-service takes it: letters, spaces, dots, apostrophes and hyphens. */
const PERSON_NAME = /^\p{L}[\p{L}\p{M} .'’-]{0,119}$/u;

/**
 * The online withdrawal statement (V14, ЗЗП чл. 52а, ал. 3): the version of its text and the person's name. The name is
 * optional here so that an older app reaches billing and gets `unknown_version`; billing refuses a statement without it.
 */
export const PlanWithdrawalBody = z
  .object({
    statementVersion: z.string().regex(VERSION),
    consumerName: z.string().trim().regex(PERSON_NAME).optional(),
  })
  .strict();

export const PlanParams = z.object({ id: uuid() }).strict();

/** `/plans/{key}/terms/{version}` (V42). */
export const PlanTermsParams = z
  .object({
    key: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,59}$/),
    version: z.string().regex(VERSION),
  })
  .strict();

/** `?language=` of the plan's terms and of a stored confirmation; Bulgarian when left out. */
export const PlanLanguageQuery = z.object({ language: z.enum(['bg', 'en']).optional() }).strict();

export const IdempotencyKeyHeader = uuid();

/** The checked statement as billing's input (no key is set to `undefined`). */
export function withdrawalInputOf(body: z.infer<typeof PlanWithdrawalBody>): PlanWithdrawalInput {
  return {
    statementVersion: body.statementVersion,
    ...(body.consumerName ? { consumerName: body.consumerName } : {}),
  };
}

/** The checked body as billing's input (no key is set to `undefined`). */
export function purchaseInputOf(body: z.infer<typeof PlanPurchaseBody>): PlanPurchaseInput {
  return {
    planKey: body.planKey,
    ...(body.termsVersion ? { termsVersion: body.termsVersion } : {}),
    ...(body.expressRequest ? { expressRequest: body.expressRequest } : {}),
    ...(body.withdrawalAcknowledgement
      ? { withdrawalAcknowledgement: body.withdrawalAcknowledgement }
      : {}),
    ...(body.taxYear === undefined ? {} : { taxYear: body.taxYear }),
    ...(body.country ? { country: body.country } : {}),
  };
}
