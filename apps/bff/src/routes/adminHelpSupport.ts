import type { FastifyInstance } from 'fastify';
import {
  ArticleChangeBody,
  IdParams,
  InboxQuery,
  NewArticleBody,
  SupportReplyBody,
} from '../schemas/helpSupport.js';
import type { AdminHelpSupportService } from '../services/helpSupport.js';
import { principal } from './adminFlags.js';
import { forward, invalid, problem } from './problem.js';

/** `/api/admin/help/articles*` (OP08): article editing for ADMIN, checked here and again by admin-service. */
function registerArticleRoutes(app: FastifyInstance, help: AdminHelpSupportService): void {
  app.get('/api/admin/help/articles', async (req, reply) =>
    forward(req, reply, () => help.articles(principal(req.admin))),
  );

  app.post('/api/admin/help/articles', async (req, reply) => {
    const body = NewArticleBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, () => help.createArticle(principal(req.admin), body.data));
  });

  app.get('/api/admin/help/articles/:id', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'article_not_found', 'Not found');
    return forward(req, reply, () => help.article(principal(req.admin), params.data.id));
  });

  app.put('/api/admin/help/articles/:id', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'article_not_found', 'Not found');
    const body = ArticleChangeBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, () =>
      help.changeArticle(principal(req.admin), params.data.id, body.data),
    );
  });

  for (const action of ['publish', 'unpublish'] as const) {
    app.post(`/api/admin/help/articles/:id/${action}`, async (req, reply) => {
      const params = IdParams.safeParse(req.params);
      if (!params.success) return problem(req, reply, 404, 'article_not_found', 'Not found');
      return forward(req, reply, () =>
        help.setArticleStatus(principal(req.admin), params.data.id, action),
      );
    });
  }
}

/** `/api/admin/support/requests*` (OP08): the support inbox for SUPPORT and ADMIN. Messages are never logged. */
function registerInboxRoutes(app: FastifyInstance, help: AdminHelpSupportService): void {
  app.get('/api/admin/support/requests', async (req, reply) => {
    const query = InboxQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => help.inbox(principal(req.admin), query.data.status));
  });

  app.get('/api/admin/support/requests/:id', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'request_not_found', 'Not found');
    return forward(req, reply, () => help.inboxRequest(principal(req.admin), params.data.id));
  });

  app.post('/api/admin/support/requests/:id/replies', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'request_not_found', 'Not found');
    const body = SupportReplyBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return forward(req, reply, () =>
      help.reply(principal(req.admin), params.data.id, body.data.message),
    );
  });

  app.post('/api/admin/support/requests/:id/close', async (req, reply) => {
    const params = IdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'request_not_found', 'Not found');
    return forward(req, reply, () => help.close(principal(req.admin), params.data.id));
  });
}

/** Help articles and the support inbox of the admin panel (OP08). */
export function registerAdminHelpSupportRoutes(
  app: FastifyInstance,
  help: AdminHelpSupportService,
): void {
  registerArticleRoutes(app, help);
  registerInboxRoutes(app, help);
}
