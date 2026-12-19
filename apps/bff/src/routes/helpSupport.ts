import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  HelpLanguageQuery,
  HelpListQuery,
  IdParams,
  NewSupportRequestBody,
  SlugParams,
} from '../schemas/helpSupport.js';
import type { HelpSupportService } from '../services/helpSupport.js';
import { languageOf } from '../services/records.js';
import { forward, invalid, problem } from './problem.js';

const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 401, 'unauthenticated', 'Sign in required');

/** The language asked for, else the caller's own (`Accept-Language`, `bg` unless English). */
const languageFor = (req: FastifyRequest, asked: string | undefined) =>
  asked ?? languageOf(req.headers['accept-language']);

/**
 * `/api/v1/help/articles*` and `/api/v1/support/requests*` (OP08): help articles and the person's own support requests,
 * for a signed-in person (cookie or the phone app's bearer). admin-service decides and hides everything while the flag
 * `support.help_center` is off. Messages pass through and are never logged.
 */
export function registerHelpSupportRoutes(app: FastifyInstance, help: HelpSupportService): void {
  app.get('/api/v1/help/articles', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const query = HelpListQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const { token } = req.auth;
    return forward(req, reply, () =>
      help.articles(token, languageFor(req, query.data.lang), query.data.q),
    );
  });

  app.get('/api/v1/help/articles/:slug', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = SlugParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'article_not_found', 'Not found');
    const query = HelpLanguageQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const { token } = req.auth;
    return forward(req, reply, () =>
      help.article(token, params.data.slug, languageFor(req, query.data.lang)),
    );
  });

  app.get('/api/v1/support/requests', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const { token } = req.auth;
    return forward(req, reply, () => help.requests(token));
  });

  app.post('/api/v1/support/requests', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const body = NewSupportRequestBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const { token } = req.auth;
    return forward(req, reply, () => help.createRequest(token, body.data));
  });

  app.get('/api/v1/support/requests/:id', async (req, reply) => {
    if (!req.auth) return unauthenticated(req, reply);
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'request_not_found', 'Not found');
    const { token } = req.auth;
    return forward(req, reply, () => help.request(token, params.data.id));
  });
}
