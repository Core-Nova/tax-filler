/** "Change password" and "Change e-mail" (G17a): answers of the BFF and the token of the e-mail link. */

/** How many other devices a change signed out (this one stays). */
export interface EndedCount {
  ended: number;
}

/** A link went to the new address if it can be used; it works until `expiresAt`. */
export interface EmailChangeSent {
  status: 'verification_sent';
  expiresAt: string;
}

/** The shape of a link token (base64url, as identity makes it); anything else is not sent anywhere. */
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;

/** The token of `?emailChange=` from the link in the e-mail, or undefined when absent or malformed. */
export function emailChangeTokenOf(param: string | string[] | undefined): string | undefined {
  const value = Array.isArray(param) ? param[0] : param;
  return value && TOKEN.test(value) ? value : undefined;
}

/** The shortest password identity accepts (registration rules); the client only hints, identity decides. */
export const MIN_PASSWORD_LENGTH = 10;
