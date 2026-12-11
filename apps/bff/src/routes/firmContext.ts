import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FirmClaims } from '../models/firm.js';
import { firmClaimsOf } from '../services/firmClaims.js';
import type { FirmCaller } from '../services/firmScreens.js';
import { languageOf } from '../services/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { passThrough, problem } from './problem.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set on `/api/firm/` routes for a firm member (token `ws` with a firm role). */
    firm?: FirmClaims;
  }
}

const FIRM_PREFIX = '/api/firm/';

/** The caller of a firm route; the gate has set `req.firm`, so both are present. */
export function callerOf(req: FastifyRequest): FirmCaller {
  return {
    token: req.auth?.token ?? '',
    claims: req.firm as FirmClaims,
    language: languageOf(req.headers['accept-language']),
  };
}

/** The firm gate: signed in (else 401) and a member of an active firm (token `ws`, a firm role; else 404). */
export async function firmGate(req: FastifyRequest, reply: FastifyReply) {
  if (!req.url.startsWith(FIRM_PREFIX)) return;
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const claims = firmClaimsOf(req.auth.token);
  if (!claims) return problem(req, reply, 404, 'not_found', 'Not found');
  req.firm = claims;
}

/** Runs one upstream call and passes its answer on; no answer (timeout, refused connection) is 502. */
export async function upstreamOr502(
  req: FastifyRequest,
  reply: FastifyReply,
  call: () => Promise<UpstreamResponse>,
) {
  try {
    return passThrough(req, reply, await call());
  } catch (e) {
    req.log.warn({ err: (e as Error).name }, 'firm upstream call failed');
    return problem(req, reply, 502, 'upstream_unavailable', 'Please try again');
  }
}
