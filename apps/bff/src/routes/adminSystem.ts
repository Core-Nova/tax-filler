import type { FastifyInstance } from 'fastify';
import { mayUse } from '../services/adminAccess.js';
import type { SystemVersionsService } from '../services/systemVersions.js';
import { principal } from './adminFlags.js';
import { problem } from './problem.js';

/** `/api/admin/system/versions`: the version of every service and drift, for role ADMIN (checked here; the services' `/version` is public). */
export function registerAdminSystemRoutes(
  app: FastifyInstance,
  versions: SystemVersionsService,
): void {
  app.get('/api/admin/system/versions', async (req, reply) => {
    if (!mayUse(principal(req.admin).roles, 'system')) {
      return problem(req, reply, 403, 'staff_role_required', 'The request could not be completed');
    }
    return versions.collect();
  });
}
