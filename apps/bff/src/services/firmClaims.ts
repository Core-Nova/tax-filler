import { decodeJwt } from 'jose';
import { CONTACT_ROLE, type FirmClaims } from '../models/firm.js';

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
