import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import { problem } from './problem.js';

export function isAdminPath(url: string): boolean {
  return url === '/api/admin' || url.startsWith('/api/admin/') || url.startsWith('/api/admin?');
}

/**
 * `/api/admin` answers only to the admin app: the request's Origin must be the admin app's, or,
 * when the browser sends none (same-origin GET, navigation), its Host must be. Anything else gets
 * a plain 404, so the taxpayer site does not reveal that an admin API exists. The admin origin
 * also gets CORS with credentials, preflight included.
 */
export function registerAdminGate(app: FastifyInstance, config: Config): void {
  const adminUrl = new URL(config.ADMIN_APP_ORIGIN);
  app.addHook('onRequest', async (req, reply) => {
    if (!isAdminPath(req.url)) return;
    const origin = req.headers.origin;
    const matches =
      origin !== undefined ? origin === adminUrl.origin : req.headers.host === adminUrl.host;
    if (!matches) return problem(req, reply, 404, 'not_found', 'Not found');
    if (origin === undefined) return;
    reply.header('access-control-allow-origin', adminUrl.origin);
    reply.header('access-control-allow-credentials', 'true');
    reply.header('vary', 'Origin');
    if (req.method === 'OPTIONS') {
      reply.header('access-control-allow-methods', 'GET,POST,PUT,DELETE');
      reply.header('access-control-allow-headers', 'content-type,x-csrf-token,x-request-id');
      reply.header('access-control-max-age', '600');
      return reply.code(204).send();
    }
  });
}
