/**
 * OP03: one opened screen of the app, counted by its route template only. The rule for what a template is must stay in
 * step with admin-service's `RouteTemplateFilter` (services/admin-service/.../service/RouteTemplateFilter.kt), the
 * second line of defence that counts anything else under `(other)`: the same word, bracket and colon segments and the
 * same 120 characters. The BFF is stricter on the edges: it refuses a query string, a fragment and a trailing `/`
 * instead of cutting them off, so nothing but a clean template ever leaves the BFF.
 */

/** Longest template accepted (admin-service's `MAX_LENGTH`). */
export const MAX_ROUTE_LENGTH = 120;

/** A lower-case word, words joined by `-` (`cases`, `tax-years`). */
const WORD = /^[a-z]+(-[a-z]+)*$/;
/** An Expo Router placeholder: `[id]`, `[...rest]`. */
const BRACKET = /^\[(\.\.\.)?[a-zA-Z]+]$/;
/** A colon placeholder: `:id`. */
const COLON = /^:[a-zA-Z]+$/;

const safeSegment = (segment: string): boolean =>
  WORD.test(segment) || BRACKET.test(segment) || COLON.test(segment);

/** True when `route` is a route template the analytics may count; anything else is refused, never cleaned up. */
export function isRouteTemplate(route: string): boolean {
  if (route.length === 0 || route.length > MAX_ROUTE_LENGTH || !route.startsWith('/')) return false;
  if (route === '/') return true;
  return route.slice(1).split('/').every(safeSegment);
}

/** The only thing passed on about the visitor's device. */
export type DeviceClass = 'phone' | 'desktop';

const PHONE_AGENT = /Mobi|Android|iPhone|iPod/i;

/** `phone` or `desktop` from the request's User-Agent; the header itself is never passed on. */
export function deviceClass(userAgent: string | undefined): DeviceClass {
  return userAgent !== undefined && PHONE_AGENT.test(userAgent) ? 'phone' : 'desktop';
}

const headerValue = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** True when the request says Do Not Track (`DNT: 1`) or Global Privacy Control (`Sec-GPC: 1`): nothing is sent. */
export function refusesTracking(headers: Record<string, string | string[] | undefined>): boolean {
  return (
    headerValue(headers.dnt)?.trim() === '1' || headerValue(headers['sec-gpc'])?.trim() === '1'
  );
}

/** What is sent for one page view: the template and the device class, nothing about the person. */
export interface PageView {
  route: string;
  device: DeviceClass;
}

/** Sends one page view to the analytics store; false when it could not (never throws). */
export interface PageViewSender {
  send(view: PageView): Promise<boolean>;
}
