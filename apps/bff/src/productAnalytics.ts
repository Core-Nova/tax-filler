import { UmamiPageViewSender } from './clients/umami.js';
import type { Config } from './config.js';
import { metrics } from './metrics.js';
import type { PageViewSender } from './models/pageView.js';
import type { RateLimiter } from './rateLimit.js';
import { ProductAnalyticsService } from './services/productAnalytics.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Umami's base URL when it is an http(s) address without credentials, else undefined. */
function umamiBase(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const url = new URL(trimmed);
    const web = url.protocol === 'http:' || url.protocol === 'https:';
    return web && !url.username && !url.password ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * OP03: the Umami sender, or null when `UMAMI_URL` or `UMAMI_WEBSITE_ID` is missing or malformed (the default): then
 * `POST /api/analytics/view` never makes a network call, whatever the flag says.
 */
export function buildPageViewSender(
  config: Config,
  fetchImpl?: typeof fetch,
): PageViewSender | null {
  const url = umamiBase(config.UMAMI_URL);
  const websiteId = config.UMAMI_WEBSITE_ID.trim();
  if (!url || !UUID.test(websiteId)) return null;
  return new UmamiPageViewSender(
    {
      url,
      websiteId,
      hostname: new URL(config.APP_URL).hostname,
      timeoutMs: config.UMAMI_TIMEOUT_MS,
    },
    fetchImpl,
  );
}

export interface ProductAnalyticsWiring {
  /** The flag `ops.product_analytics`, read through the flag client at every view. */
  enabled: () => Promise<boolean>;
  limiter: RateLimiter;
  fetchImpl?: typeof fetch;
}

/** The service the server runs: the configured sender (or none), the flag, the shared limiter and the counter. */
export function buildProductAnalytics(
  config: Config,
  wiring: ProductAnalyticsWiring,
): ProductAnalyticsService {
  return new ProductAnalyticsService({
    sender: buildPageViewSender(config, wiring.fetchImpl),
    enabled: wiring.enabled,
    limiter: wiring.limiter,
    limits: {
      limit: config.ANALYTICS_RATE_LIMIT,
      windowSeconds: config.ANALYTICS_RATE_WINDOW_SECONDS,
    },
    count: (outcome) => metrics().pageView(outcome),
  });
}
