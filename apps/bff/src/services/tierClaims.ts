import { decodeJwt } from 'jose';

/** The account tiers of identity-service (AC02). */
export type AccountTier = 'personal' | 'accountant';

/**
 * The `tier` claim of an access token the BFF already trusts (verified on a bearer request; obtained by the BFF itself
 * for a cookie session). Read per request, so a refreshed token's new tier counts at once. Anything else, including an
 * exchanged token (whose tier is in `act`), reads as personal: a tier never widens by accident.
 */
export function tierOf(token: string): AccountTier {
  try {
    return decodeJwt(token)['tier'] === 'accountant' ? 'accountant' : 'personal';
  } catch {
    return 'personal';
  }
}
