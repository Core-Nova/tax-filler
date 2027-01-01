import { z } from 'zod';
import { uuid } from './formats.js';

/** The delegable scopes (identity-service refuses anything else with `scope_not_delegable`). */
const Scope = z.enum([
  'case:read',
  'case:write',
  'documents:read',
  'documents:write',
  'filing:prepare',
]);

/** A client invites an accountant: address, what the accountant may do, which years and the grant's last day. */
export const InvitationBody = z
  .object({
    email: z.email().max(254),
    scopes: z.array(Scope).min(1).max(10),
    taxYears: z.array(z.number().int().min(2020).max(2100)).min(1).max(10),
    countries: z
      .array(z.string().regex(/^[A-Za-z]{2}$/))
      .max(10)
      .optional(),
    lastDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

/** The code from the invitation mail; identity checks it, the BFF only bounds its size. */
export const AcceptBody = z.object({ code: z.string().min(1).max(200) }).strict();

export const IdParams = z.object({ id: uuid() });

export const GrantParams = z.object({ grantId: uuid() });
