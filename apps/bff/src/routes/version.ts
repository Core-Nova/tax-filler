import type { FastifyInstance } from 'fastify';
import type { BuildInfo } from '../models/version.js';
import { ownBuildInfo } from '../services/systemVersions.js';

/** `GET /version`: which build this BFF is, without a session (like `/api/v1/health`; PV22). */
export function registerVersionRoute(
  app: FastifyInstance,
  own: () => BuildInfo = ownBuildInfo,
): void {
  app.get('/version', async () => own());
}
