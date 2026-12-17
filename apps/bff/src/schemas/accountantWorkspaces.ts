import { z } from 'zod';

/** A workspace id: identity's workspace (solo or firm) uuid. */
export const WorkspaceParams = z.object({ id: z.string().uuid() });

/** A managed client of a workspace (AC06: the taxpayer's user id). */
export const ClientParams = z.object({ id: z.string().uuid(), taxpayerId: z.string().uuid() });

/** The slot table of one season; `taxpayerId` adds whether that client holds a slot. */
export const SlotsQuery = z
  .object({
    season: z.coerce.number().int().min(2000).max(2100),
    taxpayerId: z.string().uuid().optional(),
  })
  .strict();

/** A managed client to create (AC06 decides what else it holds); the name is for the accountant's list only. */
export const CreateClientBody = z
  .object({ displayName: z.string().trim().min(1).max(200) })
  .strict();

/** Invites a managed client to their own account; identity sends the mail, the address is never stored here. */
export const InviteClientBody = z.object({ email: z.string().email().max(254) }).strict();

/** Archive takes no fields; an empty object (or no body) is the only shape. */
export const EmptyBody = z.object({}).strict();
