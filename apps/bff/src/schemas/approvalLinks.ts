import { z } from 'zod';

/** The link token of an approval link (AC07): 64 characters of base64url, from the page's path, sent in a body. */
export const LinkToken = z.string().regex(/^[A-Za-z0-9_-]{64}$/);

/** `open` and `code`: the link token only. */
export const LinkTokenBody = z.object({ token: LinkToken }).strict();

/** `verify`: the link token and the 6-digit code from the second mail. */
export const LinkVerifyBody = z
  .object({
    token: LinkToken,
    code: z
      .string()
      .trim()
      .regex(/^[0-9]{6}$/),
  })
  .strict();

/** The client's decision: approve, or decline with a reason (1 to 500 characters, never logged). */
export const LinkDecisionBody = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve') }).strict(),
  z.object({ decision: z.literal('decline'), reason: z.string().trim().min(1).max(500) }).strict(),
]);

/** Sending the link takes no fields: the case comes from the path, the binding from filing-service. */
export const SendLinkBody = z.object({}).strict();
