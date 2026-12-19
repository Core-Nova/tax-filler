import type { FastifyInstance } from 'fastify';
import { type MetricsRecorder, SafeMetrics, metrics } from '../metrics.js';

/** The path the scrape uses. Outside `/api`: the ingress and Kong route no such path (deploy/platform/monitoring). */
export const METRICS_PATH = '/metrics';

/**
 * OP01: `GET /metrics` in the Prometheus text format and the hook that times every request. No session: the route is
 * reachable only inside the cluster (the NetworkPolicy allow-scrape-bff admits Prometheus alone; public traffic enters
 * through the ingress and Kong, which route no `/metrics`). Scrapes are not counted.
 */
export function registerMetricsRoute(
  app: FastifyInstance,
  source: MetricsRecorder = metrics(),
): void {
  const recorder = new SafeMetrics(source);
  app.get(METRICS_PATH, async (_req, reply) => {
    try {
      const { contentType, body } = await recorder.render();
      return await reply.header('content-type', contentType).send(body);
    } catch {
      return reply.code(503).header('content-type', 'text/plain').send('unavailable\n');
    }
  });
  app.addHook('onResponse', (req, reply, done) => {
    const route = req.routeOptions?.url;
    if (route !== METRICS_PATH) {
      recorder.request(req.method, route, reply.statusCode, reply.elapsedTime / 1000);
    }
    done();
  });
}
