import { decodeJwt } from 'jose';
import { CONTACT_ROLE, type FirmClaims } from '../models/firm.js';
import type { PortalClaims } from '../models/portal.js';

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/**
 * The firm claims of an access token the BFF already trusts (verified on a bearer request; obtained by the BFF itself
 * for a cookie session). Read on every request, so a refreshed token's new `ws` or `ws_roles` count at once. Undefined
 * when the token has no active firm (`ws`) or carries only the portal contact role: `/api/firm` is then 404.
 */
export function firmClaimsOf(token: string): FirmClaims | undefined {
  let payload: Record<string, unknown>;
  try {
    payload = decodeJwt(token);
  } catch {
    return undefined;
  }
  const firmId = payload['ws'];
  const memberId = payload.sub;
  if (typeof firmId !== 'string' || firmId === '' || typeof memberId !== 'string') return undefined;
  const roles = strings(payload['ws_roles']).filter((role) => role !== CONTACT_ROLE);
  return roles.length > 0 ? { memberId, firmId, roles } : undefined;
}

/**
 * The portal claims of an access token: the firm (`ws`) of a token whose `ws_roles` hold the portal contact role.
 * Undefined otherwise (`/api/portal` is then 404).
 */
export function portalClaimsOf(token: string): PortalClaims | undefined {
  let payload: Record<string, unknown>;
  try {
    payload = decodeJwt(token);
  } catch {
    return undefined;
  }
  const firmId = payload['ws'];
  const accountId = payload.sub;
  if (typeof firmId !== 'string' || firmId === '' || typeof accountId !== 'string')
    return undefined;
  return strings(payload['ws_roles']).includes(CONTACT_ROLE) ? { accountId, firmId } : undefined;
}

/** When the token expires (ms since the epoch), or undefined when it names no `exp`. */
export function tokenExpiresAt(token: string): number | undefined {
  try {
    const exp = decodeJwt(token).exp;
    return typeof exp === 'number' ? exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}
