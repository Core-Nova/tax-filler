import type { components } from '@taxfiller/api-types';
import type { Failure } from './finish.js';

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

/** The deny reason the services give a delegated token on an owner-in-person route; the BFF answers it the same way. */
export const OWNER_IN_PERSON: Failure = {
  ok: false,
  status: 403,
  code: 'owner_in_person_required',
};

/**
 * Routes only the account owner uses in person: the consents (D15, V13 health data) the plans on offer (V31) and the paid plans (V14). They
 * carry the person's own token, so while the session acts for a client the services would see no `act` claim and
 * answer for the accountant's own account; the BFF refuses them itself instead (403 `owner_in_person_required`).
 */
export function ownerInPersonOnly(path: string): boolean {
  return (
    path === '/api/v1/account/consents' ||
    path === '/api/v1/plans' ||
    path === '/api/v1/plan-purchases' ||
    path.startsWith('/api/v1/plan-purchases/')
  );
}
