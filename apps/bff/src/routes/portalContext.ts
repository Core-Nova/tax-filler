import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PortalAccess, PortalClaims } from '../models/portal.js';
import { portalClaimsOf } from '../services/firmClaims.js';
import { chooseClient, type PortalCaller, type PortalService } from '../services/portal.js';
import { languageOf } from '../services/records.js';
import { problem } from './problem.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set on `/api/portal/` routes for a contact with an active portal access in the token's firm. */
    portal?: { claims: PortalClaims; accesses: PortalAccess[] };
  }
}

const PORTAL_PREFIX = '/api/portal/';

/** The caller of a portal route; the gate has set `req.portal`. */
export function portalCallerOf(req: FastifyRequest): PortalCaller {
  const portal = req.portal as { claims: PortalClaims; accesses: PortalAccess[] };
  return {
    token: req.auth?.token ?? '',
    claims: portal.claims,
    accesses: portal.accesses,
    language: languageOf(req.headers['accept-language']),
  };
}

/**
 * The portal gate: signed in (else 401), a token for a portal contact (`ws` and `ws_roles: [contact]`) with at least
 * one active portal access in that firm (else 404, as for anything the caller may not know exists).
 */
export function portalGate(portal: PortalService) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.url.startsWith(PORTAL_PREFIX)) return;
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const claims = portalClaimsOf(req.auth.token);
    if (!claims) return problem(req, reply, 404, 'not_found', 'Not found');
    const accesses = await portal.accessesOf(claims);
    if (accesses.length === 0) return problem(req, reply, 404, 'not_found', 'Not found');
    req.portal = { claims, accesses };
  };
}

/** The client group of the request, or its problem (400 `client_required`, 404). */
export function clientOr(
  req: FastifyRequest,
  reply: FastifyReply,
  client?: string,
  entityId?: string,
): string | undefined {
  const choice = chooseClient(portalCallerOf(req).accesses, client, entityId);
  if (choice.ok) return choice.clientId;
  if (choice.code === 'not_found') problem(req, reply, 404, 'not_found', 'Not found');
  else problem(req, reply, 400, 'client_required', 'Choose a client');
  return undefined;
}
