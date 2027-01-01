import { z } from 'zod';

/** Paging of "who saw my data": an opaque cursor from the previous page and a page size of 1 to 100. */
export const DataAccessQuery = z
  .object({
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const SessionParams = z.object({ id: z.string().min(1).max(200) });

/**
 * The password typed again to delete the account; identity checks it, the BFF only bounds its size. Left out only by an
 * account without a password, which confirmed with Google first (identity decides which proof the account needs).
 */
export const DeleteAccountBody = z
  .object({ password: z.string().min(1).max(128).optional() })
  .strict();

/** `POST /api/v1/account/reauthentication` (G17): the password typed again; identity checks it, the BFF only bounds its size. */
export const ReauthenticateBody = z.object({ password: z.string().min(1).max(128) }).strict();

/**
 * Optional body of the two Google step starts: the phone app's way back (its registered redirect URI and its own random
 * state). The BFF checks the shape only; identity decides whether the address is a registered one of the app.
 */
export const AppReturnBody = z
  .object({
    returnTo: z.string().min(1).max(200),
    state: z.string().regex(/^[A-Za-z0-9_-]{22,128}$/),
  })
  .strict();
export type AppReturn = z.infer<typeof AppReturnBody>;

/** `POST /api/v1/account/password` (G17a): the new password; identity applies the password rules, the BFF only bounds its size. */
export const ChangePasswordBody = z.object({ newPassword: z.string().min(1).max(128) }).strict();

/** `POST /api/v1/account/email-change` (G17a): the new address, trimmed; identity decides whether it can be used. */
export const EmailChangeBody = z
  .object({ email: z.string().trim().pipe(z.email().max(254)) })
  .strict();

/** `POST /api/v1/account/email-change/confirm` (G17a): the token of the link sent to the new address. */
export const EmailChangeConfirmBody = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/) })
  .strict();

/** `POST /api/v1/account/consents` (D15): a decision on one purpose; identity checks the purpose and the version. */
export const ConsentBody = z
  .object({
    purpose: z.string().regex(/^[a-z][a-z_]{0,39}$/),
    version: z.string().min(1).max(40),
    decision: z.enum(['given', 'withdrawn']),
  })
  .strict();

/** `PUT /api/v1/account/phone` (AF21): the number in international format (E.164); the app removes spaces and dashes. */
export const PhoneBody = z
  .object({
    number: z
      .string()
      .trim()
      .regex(/^\+[0-9]{7,15}$/),
  })
  .strict();

/** `POST /api/v1/account/phone/confirm` (AF21): the 6 digits that were texted. */
export const PhoneCodeBody = z.object({ code: z.string().regex(/^[0-9]{6}$/) }).strict();
