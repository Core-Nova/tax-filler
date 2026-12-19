import type { AdminApi } from '@taxfiller/api-types';

/** OP03: the product analytics admin-service adds to the summary (aggregates from the self-hosted Umami). */
export type UsageAnalytics = AdminApi.components['schemas']['UsageAnalytics'];
export type PeriodAnalytics = AdminApi.components['schemas']['PeriodAnalytics'];

/** The summary periods in display order. */
export const ANALYTICS_PERIODS: readonly { id: string; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
];

/** The period whose top pages are listed. */
export const TOP_ROUTES_PERIOD = '30d';

/** Route templates admin-service could not show as they were (ids, numbers and the like) are counted here. */
export const OTHER_ROUTE = '(other)';

export type AnalyticsView =
  | { kind: 'available'; periods: Record<string, PeriodAnalytics> }
  | { kind: 'unavailable'; message: string };

/** The summary itself could not be loaded (the panel shows no second alert). */
export const SUMMARY_FAILED =
  'Product analytics source unavailable: the summary could not be loaded.';

const OFF_TEXT =
  'Product analytics source unavailable: it is not set up or is switched off. The counters below are not affected.';
const DOWN_TEXT =
  'Product analytics source unavailable: it did not answer. The counters below are not affected.';

/**
 * What the panel shows for the summary's `analytics` field. A missing field (an older admin-service or BFF) counts as
 * off, so the screen keeps working with the counters alone.
 */
export function analyticsView(analytics: UsageAnalytics | undefined): AnalyticsView {
  if (analytics?.status === 'available') return { kind: 'available', periods: analytics.periods };
  if (analytics?.status === 'unavailable') return { kind: 'unavailable', message: DOWN_TEXT };
  return { kind: 'unavailable', message: OFF_TEXT };
}

/** How a route template is shown: `(other)` gets words, everything else stays as it is. */
export function routeLabel(route: string): string {
  return route === OTHER_ROUTE ? 'Other pages (not shown one by one)' : route;
}
