import type { PageView, PageViewSender } from '../models/pageView.js';
import type { RateLimiter } from '../rateLimit.js';

/** OP03: the flag that switches page-view counting on (off by default; flags/registry.yaml). */
export const PRODUCT_ANALYTICS_FLAG = 'ops.product_analytics';

/** What happened to one page view, as counted in `bff_analytics_views_total{outcome}`. */
export type PageViewOutcome = 'sent' | 'failed' | 'rate_limited';

export interface ProductAnalyticsDeps {
  /** The configured sender, or null when Umami's URL or website id is missing (nothing is ever sent). */
  sender: PageViewSender | null;
  /** The flag, read through the flag client at every view. */
  enabled: () => Promise<boolean>;
  limiter: RateLimiter;
  limits: { limit: number; windowSeconds: number };
  /** Counts an outcome; never throws. */
  count: (outcome: PageViewOutcome) => void;
}

/** One request to count a view: the template, the device class, the privacy signal and who to rate-limit. */
export interface PageViewCall {
  view: PageView;
  /** `DNT: 1` or `Sec-GPC: 1` was sent. */
  refusesTracking: boolean;
  /** The session, user or client address the limit is counted on (hashed by the limiter, never sent on). */
  subject: string;
}

export type PageViewVerdict = { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * Decides whether one page view is sent to the analytics store and sends it. Off unless every gate holds (configured,
 * no privacy signal, flag on); off, a failing flag client, a failing limiter or a failing store all end quietly as
 * "accepted" so the app never notices. Only an exceeded limit is refused. Holds no logger: the route is never logged.
 */
export class ProductAnalyticsService {
  constructor(private readonly deps: ProductAnalyticsDeps) {}

  async record(call: PageViewCall): Promise<PageViewVerdict> {
    const sender = this.deps.sender;
    if (!sender || call.refusesTracking || !(await this.flagOn())) return { ok: true };
    const allowed = await this.allowed(call.subject);
    if (allowed === undefined) return { ok: true };
    if (!allowed.ok) {
      this.deps.count('rate_limited');
      return allowed;
    }
    const sent = await sender.send(call.view).catch(() => false);
    this.deps.count(sent ? 'sent' : 'failed');
    return { ok: true };
  }

  private async flagOn(): Promise<boolean> {
    try {
      return await this.deps.enabled();
    } catch {
      return false;
    }
  }

  /** The limiter's verdict, or undefined when the limiter failed (then nothing is sent). */
  private async allowed(subject: string): Promise<PageViewVerdict | undefined> {
    const { limit, windowSeconds } = this.deps.limits;
    try {
      const v = await this.deps.limiter.hit('analytics-view', subject, limit, windowSeconds);
      return v.allowed ? { ok: true } : { ok: false, retryAfterSeconds: v.retryAfterSeconds };
    } catch {
      return undefined;
    }
  }
}
