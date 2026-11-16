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

const MAX_USAGE_DAYS = 366;
const DAY_MS = 86_400_000;

function parseDay(value: string): number {
  const ms = Date.parse(`${value}T00:00:00Z`);
  const valid = Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value);
  return valid ? ms : Number.NaN;
}

/** `from` and `to` are calendar days (inclusive), at most 366 of them; `taxYear` narrows year-bound metrics. */
export const UsageRangeQuery = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    taxYear: z.coerce.number().int().min(2000).max(2100).optional(),
  })
  .strict()
  .refine((q) => {
    const from = parseDay(q.from);
    const to = parseDay(q.to);
    return from <= to && (to - from) / DAY_MS < MAX_USAGE_DAYS;
  });
