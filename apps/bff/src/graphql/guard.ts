import type { FastifyRequest } from 'fastify';
import { GraphQLError } from 'graphql';
import type { ActingService } from '../services/delegation.js';
import { firmClaimsOf, portalClaimsOf } from '../services/firmClaims.js';
import type { FirmCaller } from '../services/firmScreens.js';
import type { PortalCaller, PortalService } from '../services/portal.js';
import { languageOf } from '../services/records.js';

/**
 * The shared decider of every resolver (GQ03): the same gates the REST routes run before their handler, called with
 * the same service helpers, and nothing more. Access to data stays with the services, which see the caller's token.
 */

/** What every resolver gets: the Fastify request, authenticated by the app's own hook (cookie or bearer). */
export interface GraphqlContext {
  req: FastifyRequest;
}

export type Auth = NonNullable<FastifyRequest['auth']>;

/** A refused field: null in `data`, and an error with the REST route's problem code and status. */
export function refusal(failure: { status: number; code: string }): GraphQLError {
  return new GraphQLError('The request could not be completed', {
    extensions: { code: failure.code, status: failure.status },
  });
}

/** Signed in (cookie session or bearer), as every REST route checks first; else `unauthenticated` 401. */
export function signedIn(req: FastifyRequest): Auth {
  if (!req.auth) throw refusal({ status: 401, code: 'unauthenticated' });
  return req.auth;
}

/** The firm gate of `/api/firm/` (routes/firmContext.ts): a member of an active firm, else `not_found` 404. */
export function firmCallerOf(req: FastifyRequest): FirmCaller {
  const auth = signedIn(req);
  const claims = firmClaimsOf(auth.token);
  if (!claims) throw refusal({ status: 404, code: 'not_found' });
  return { token: auth.token, claims, language: languageOf(req.headers['accept-language']) };
}

/** The portal gate of `/api/portal/` (routes/portalContext.ts): a contact with an active access, else 404. */
export async function portalCallerOf(
  req: FastifyRequest,
  portal: PortalService,
): Promise<PortalCaller> {
  const auth = signedIn(req);
  const claims = portalClaimsOf(auth.token);
  if (!claims) throw refusal({ status: 404, code: 'not_found' });
  const accesses = await portal.accessesOf(claims);
  if (accesses.length === 0) throw refusal({ status: 404, code: 'not_found' });
  return {
    token: auth.token,
    claims,
    accesses,
    language: languageOf(req.headers['accept-language']),
  };
}

/**
 * The token of the case routes (routes/delegation.ts, acting hook): the acting token while an accountant acts for a
 * client, else the caller's own. A refused renewal is the field's refusal, as the hook answers it on REST.
 */
export async function caseTokenOf(
  auth: Auth,
  acting: Pick<ActingService, 'tokenFor'> | undefined,
): Promise<string> {
  if (!acting || !auth.session) return auth.token;
  const current = await acting.tokenFor(auth.session);
  if (!current) return auth.token;
  if (!current.ok) throw refusal(current);
  return current.token;
}
