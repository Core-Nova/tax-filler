import type { components } from '@taxfiller/api-types';

/** Shapes of the delegation routes (PV10): the acting context as the browser sees it and the exchange's refusals. */

/** What `POST /api/v1/clients/{grantId}/session` and `GET /api/v1/me` show of an acting context (no token). */
export type ActingView = components['schemas']['Acting'];

/** Deny reasons the exchange answers in `error_description` and the BFF passes on as a 403 `code`. */
export const EXCHANGE_DENY_CODES = new Set([
  'grant_expired',
  'permission_missing',
  'grant_year_mismatch',
]);

/** Deny reasons of the custodian exchange (AC05) passed on as a 403 `code`; `not_found` is a 404 `client_not_found`. */
export const CUSTODIAN_DENY_CODES = new Set([
  'workspace_mismatch',
  'tier_required',
  'permission_missing',
]);

/** Case routes run with the acting token while one is open: the case, documents, finish and prepare routes. */
export function usesActingToken(path: string): boolean {
  return path === '/api/v1/cases' || path.startsWith('/api/v1/cases/');
}
