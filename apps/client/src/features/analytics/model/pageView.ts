/**
 * OP03: which screen is counted, and whether the browser asked not to be counted. Pure functions.
 *
 * The template rule mirrors the BFF's `isRouteTemplate` (apps/bff/src/models/pageView.ts) exactly: the app sends
 * nothing the BFF would refuse. `test/pageViews.test.tsx` keeps the BFF test's table row for row, so the two cannot
 * drift; change both together (and admin-service's `RouteTemplateFilter`).
 */

/** Longest template accepted (the BFF's `MAX_ROUTE_LENGTH`). */
export const MAX_ROUTE_LENGTH = 120;

/** A lower-case word, words joined by `-` (`cases`, `tax-years`). */
const WORD = /^[a-z]+(-[a-z]+)*$/;
/** An Expo Router placeholder: `[id]`, `[...rest]`. */
const BRACKET = /^\[(\.\.\.)?[a-zA-Z]+]$/;
/** A colon placeholder: `:id`. */
const COLON = /^:[a-zA-Z]+$/;

const safeSegment = (segment: string): boolean =>
  WORD.test(segment) || BRACKET.test(segment) || COLON.test(segment);

/** True when `route` is a route template the BFF accepts (same rule, same edges). */
export function isRouteTemplate(route: string): boolean {
  if (route.length === 0 || route.length > MAX_ROUTE_LENGTH || !route.startsWith('/')) return false;
  if (route === '/') return true;
  return route.slice(1).split('/').every(safeSegment);
}

const isGroup = (segment: string): boolean => segment.startsWith('(') && segment.endsWith(')');

/**
 * The route template of Expo Router's matched segments (`useSegments()`): groups such as `(tabs)` left out,
 * placeholders kept as written (`/cases/[id]`), the start page `/`. Null for anything the BFF would refuse
 * (`+not-found`, a digit or capital, over 120 characters): such a screen is not counted. Never the address bar.
 */
export function routeTemplate(segments: readonly string[]): string | null {
  const template = `/${segments.filter((segment) => !isGroup(segment)).join('/')}`;
  return isRouteTemplate(template) ? template : null;
}

/** The browser's own privacy signals (`navigator` has this shape). */
export interface BrowserSignals {
  doNotTrack?: string | null;
  globalPrivacyControl?: boolean;
}

/** True when the browser says Do Not Track or Global Privacy Control, or when there is no browser to ask. */
export function refusesTracking(signals: BrowserSignals | undefined): boolean {
  if (signals === undefined) return true;
  return signals.doNotTrack === '1' || signals.globalPrivacyControl === true;
}
