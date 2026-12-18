import type { FastifyInstance } from 'fastify';
import type { LegalService } from '../services/legal.js';
import { problem, problemWith } from './problem.js';

const DOCUMENTS = new Set([
  'terms',
  'privacy',
  'cookies',
  'accountant-terms',
  'data-processing-addendum',
]);
const CACHE = 'public, max-age=300, must-revalidate';

/**
 * `GET /api/v1/legal` and `GET /api/v1/legal/:document` (V08): the legal texts in force, readable signed out. The
 * answer is JSON (text, version, date) with the ETag of the version; a matching `If-None-Match` is a 304.
 */
export function registerLegalRoutes(app: FastifyInstance, legal: LegalService): void {
  app.get('/api/v1/legal', async (req, reply) => {
    const outcome = await legal.index();
    if (!outcome.ok) return problemWith(req, reply, outcome);
    return reply.header('cache-control', CACHE).code(200).send(outcome.value);
  });
  app.get<{ Params: { document: string }; Querystring: { lang?: string } }>(
    '/api/v1/legal/:document',
    async (req, reply) => {
      const { document } = req.params;
      const lang = req.query.lang?.toLowerCase();
      if (!DOCUMENTS.has(document)) {
        return problem(req, reply, 404, 'legal_document_not_found', 'No such document');
      }
      if (lang !== undefined && lang !== 'bg' && lang !== 'en') {
        return problem(req, reply, 404, 'legal_language_not_found', 'No such language');
      }
      const answer = await legal.document(document, lang, req.headers['if-none-match']);
      if (!answer.ok) return problemWith(req, reply, answer);
      reply.header('etag', answer.etag).header('cache-control', CACHE);
      if (answer.status === 304) return reply.code(304).send();
      return reply.code(200).send(answer.value);
    },
  );
}
