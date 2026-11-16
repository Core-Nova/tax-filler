import type { FastifyInstance } from 'fastify';
import { EmailQuery, RolesBody, UserActionParam, UserIdParam } from '../schemas/admin.js';
import type { AdminProxyService } from '../services/adminProxy.js';
import { principal } from './adminFlags.js';
import { forward, invalid } from './problem.js';

/** `/api/admin/users*`: identity's admin API for SUPPORT and ADMIN; changing roles is ADMIN only. */
export function registerAdminUserRoutes(app: FastifyInstance, proxy: AdminProxyService): void {
  app.get('/api/admin/users', async (req, reply) => {
    const query = EmailQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => proxy.findUsers(principal(req.admin), query.data.email));
  });

  app.get('/api/admin/users/:id/sessions', async (req, reply) => {
    const params = UserIdParam.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    return forward(req, reply, () => proxy.userSessions(principal(req.admin), params.data.id));
  });

  app.post('/api/admin/users/:id/:action', async (req, reply) => {
    const params = UserActionParam.safeParse(req.params);
    if (!params.success) return invalid(req, reply);
    const { id, action } = params.data;
    return forward(req, reply, () => proxy.userAction(principal(req.admin), id, action));
  });

  app.put('/api/admin/users/:id/roles', async (req, reply) => {
    const params = UserIdParam.safeParse(req.params);
    const body = RolesBody.safeParse(req.body);
    if (!params.success || !body.success) return invalid(req, reply);
    return forward(req, reply, () =>
      proxy.setRoles(principal(req.admin), params.data.id, body.data.roles),
    );
  });
}
