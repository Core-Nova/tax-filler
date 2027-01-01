import { z } from 'zod';
import { uuid } from './formats.js';

/** A workspace id: identity's workspace (solo or firm) uuid. */
export const WorkspaceParams = z.object({ id: uuid() });

/** A managed client of a workspace (AC06: the taxpayer's user id). */
export const ClientParams = z.object({ id: uuid(), taxpayerId: uuid() });

/** The slot table of one season; `taxpayerId` adds whether that client holds a slot. */
export const SlotsQuery = z
  .object({
    season: z.coerce.number().int().min(2000).max(2100),
    taxpayerId: uuid().optional(),
  })
  .strict();

/** A managed client to create (AC06): the label for the accountant's list and, optionally, the contact address. */
export const CreateClientBody = z
  .object({
    displayName: z.string().trim().min(1).max(200),
    email: z.email().max(254).optional(),
  })
  .strict();

/** Sends a managed client the claim link (AC06); identity mails it and keeps the address encrypted, the BFF keeps nothing. */
export const InviteClientBody = z.object({ email: z.email().max(254) }).strict();

/** Archive takes no fields; an empty object (or no body) is the only shape. */
export const EmptyBody = z.object({}).strict();

/** A managed client's claim (AC06, public): the code from the link, the address it went to and the new password. */
export const ClientClaimBody = z
  .object({
    code: z.string().min(1).max(200),
    email: z.email().max(254),
    password: z.string().min(1).max(128),
    acceptTerms: z.boolean(),
  })
  .strict();
