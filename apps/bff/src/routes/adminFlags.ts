import type { FastifyInstance } from 'fastify';
import type { Session } from '../session.js';
import { EnvironmentQuery, EvaluateQuery, FlagKeyParam, FlagRuleBody } from '../schemas/admin.js';
import type { AdminPrincipal, AdminProxyService } from '../services/adminProxy.js';
import { forward, invalid } from './problem.js';

/** The caller of an admin route (the authentication hook has run, so the session exists). */
export function principal(admin: { session: Session } | undefined): AdminPrincipal {
  const session = (admin as { session: Session }).session;
  return { token: session.accessToken, roles: session.roles };
}

/** `/api/admin/flags*`: admin-service's flag API for role ADMIN (checked here and again upstream). */
export function registerAdminFlagRoutes(app: FastifyInstance, proxy: AdminProxyService): void {
  app.get('/api/admin/flags', async (req, reply) => {
    const query = EnvironmentQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => proxy.listFlags(principal(req.admin), query.data.environment));
  });

  app.put('/api/admin/flags/:key', async (req, reply) => {
    const params = FlagKeyParam.safeParse(req.params);
    const query = EnvironmentQuery.safeParse(req.query);
    const body = FlagRuleBody.safeParse(req.body);
    if (!params.success || !query.success || !body.success) return invalid(req, reply);
    const { key } = params.data;
    return forward(req, reply, () =>
      proxy.updateFlag(principal(req.admin), key, query.data.environment, body.data),
    );
  });

  app.get('/api/admin/flags/:key/history', async (req, reply) => {
    const params = FlagKeyParam.safeParse(req.params);
    const query = EnvironmentQuery.safeParse(req.query);
    if (!params.success || !query.success) return invalid(req, reply);
    return forward(req, reply, () =>
      proxy.flagHistory(principal(req.admin), params.data.key, query.data.environment),
    );
  });

  app.get('/api/admin/flags/:key/evaluate', async (req, reply) => {
    const params = FlagKeyParam.safeParse(req.params);
    const query = EvaluateQuery.safeParse(req.query);
    if (!params.success || !query.success) return invalid(req, reply);
    const search = new URLSearchParams();
    if (query.data.subject) search.set('subject', query.data.subject);
    if (query.data.roles) search.set('roles', query.data.roles);
    return forward(req, reply, () =>
      proxy.evaluateFlag(principal(req.admin), params.data.key, search.toString()),
    );
  });
}
