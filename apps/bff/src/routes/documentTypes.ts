import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DocumentTypesService } from '../services/documentTypes.js';
import { firmClaimsOf } from '../services/firmClaims.js';
import { problem, problemWith } from './problem.js';

/** The browser keeps its copy and asks each time whether it is still the version (`If-None-Match`). */
const CACHE = 'private, no-cache';

/** `If-None-Match` of the request names this tag (a list of tags and weak tags included). */
function matches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag);
}

async function sendRegistry(
  service: DocumentTypesService,
  req: FastifyRequest,
  reply: FastifyReply,
) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const { token, userId } = req.auth;
  // document-service reads the flag for the active firm, else for the person: the same key here
  const outcome = await service.registry(firmClaimsOf(token)?.firmId ?? userId, token);
  if (!outcome.ok) return problemWith(req, reply, outcome);
  reply.header('etag', outcome.etag).header('cache-control', CACHE);
  if (matches(req.headers['if-none-match'], outcome.etag)) return reply.code(304).send();
  return reply.code(200).send(outcome.value);
}

/**
 * The registry of document types (TX21) for a person: whole and unchanged; the client searches and filters it. 404
 * `not_found` while the flag `documents.type_registry` is off for the caller.
 */
export function registerDocumentTypeRoute(
  app: FastifyInstance,
  service: DocumentTypesService,
): void {
  app.get('/api/v1/document-types', async (req, reply) => sendRegistry(service, req, reply));
}

/** The same answer for a member of a firm; after the firm gate, which sets `req.firm`. */
export function registerFirmDocumentTypeRoute(
  app: FastifyInstance,
  service: DocumentTypesService,
): void {
  app.get('/api/firm/v1/document-types', async (req, reply) => {
    if (!req.firm) return problem(req, reply, 404, 'not_found', 'Not found');
    return sendRegistry(service, req, reply);
  });
}
