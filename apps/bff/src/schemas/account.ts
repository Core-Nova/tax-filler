import { z } from 'zod';

export const SessionParams = z.object({ id: z.string().min(1).max(200) });

/** The password typed again to delete the account; identity checks it, the BFF only bounds its size. */
export const DeleteAccountBody = z.object({ password: z.string().min(1).max(128) }).strict();
