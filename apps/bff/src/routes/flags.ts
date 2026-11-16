import type { FastifyInstance } from 'fastify';
import type { ClientFlagService } from '../services/flags.js';

/**
 * `GET /api/v1/flags`: the `client: true` flags evaluated for the signed-in user, or the values
 * everyone gets when nobody is signed in. Flags never carry data, so no session is required.
 */
export function registerFlagRoutes(app: FastifyInstance, flags: ClientFlagService): void {
  app.get('/api/v1/flags', async (req) => {
    const subject = req.auth ? { userId: req.auth.userId, roles: req.auth.roles } : null;
    return flags.forSubject(subject);
  });
}
