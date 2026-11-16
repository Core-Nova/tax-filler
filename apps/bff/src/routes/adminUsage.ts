import type { FastifyInstance } from 'fastify';
import { UsageRangeQuery } from '../schemas/admin.js';
import type { AdminProxyService } from '../services/adminProxy.js';
import { principal } from './adminFlags.js';
import { forward, invalid } from './problem.js';

/** `/api/admin/usage*`: admin-service's usage counters for ANALYST and ADMIN (checked here and again upstream). */
export function registerAdminUsageRoutes(app: FastifyInstance, proxy: AdminProxyService): void {
  app.get('/api/admin/usage/summary', async (req, reply) =>
    forward(req, reply, () => proxy.usageSummary(principal(req.admin))),
  );

  app.get('/api/admin/usage/daily', async (req, reply) => {
    const query = UsageRangeQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => proxy.usageDaily(principal(req.admin), query.data));
  });

  app.get('/api/admin/usage/funnel', async (req, reply) => {
    const query = UsageRangeQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return forward(req, reply, () => proxy.usageFunnel(principal(req.admin), query.data));
  });
}
