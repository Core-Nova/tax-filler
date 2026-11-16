import { z } from 'zod';

/** Environments admin-service knows; anything else is rejected before it leaves the BFF. */
export const EnvironmentQuery = z.object({
  environment: z.enum(['dev', 'staging', 'prod']).optional(),
});

export const FlagKeyParam = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
});

export const UserIdParam = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });

export const UserActionParam = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  action: z.enum(['lock', 'unlock', 'resend-verification', 'sign-out-everywhere']),
});

export const EmailQuery = z.object({ email: z.string().email().max(254) });

/** The whole rule replaces the previous one, as in admin-service. */
export const FlagRuleBody = z
  .object({
    everyone: z.boolean(),
    percentage: z.number().int().min(0).max(100).nullable(),
    allowList: z.array(z.string().min(1).max(100)).max(500),
    roles: z.array(z.string().min(1).max(40)).max(20),
    variant: z.string().min(1).max(100).nullable(),
  })
  .strict();

export const RolesBody = z
  .object({ roles: z.array(z.string().regex(/^[A-Z][A-Z_]{1,39}$/)).max(10) })
  .strict();

export const EvaluateQuery = z.object({
  subject: z.string().max(100).optional(),
  roles: z.string().max(200).optional(),
});
