import type { FastifyReply, FastifyRequest } from 'fastify';

/** When an endpoint was deprecated, when it goes, and what replaces it. Dates are ISO (`2027-06-30`). */
export interface Deprecation {
  since: string;
  /** The last day the endpoint is served (UTC). */
  sunset: string;
  /** Path or URL of the replacement, sent as `Link: <...>; rel="successor-version"`. */
  successor?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDay(day: string): number {
  const ms = Date.parse(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(ms)) {
    throw new Error(`not an ISO date: ${day}`);
  }
  return ms;
}

/**
 * The headers of a deprecation notice (PV14): `Deprecation: @<unix seconds>` (RFC 9745), `Sunset: <HTTP date>`
 * (RFC 8594, the end of the sunset day) and the optional successor `Link`. Pure; same shape as
 * `DeprecationHeaders` in libs/web.
 */
export function deprecationHeaders(notice: Deprecation): Record<string, string> {
  const since = parseDay(notice.since);
  const sunset = parseDay(notice.sunset);
  if (sunset < since)
    throw new Error(`sunset ${notice.sunset} is before deprecation ${notice.since}`);
  const headers: Record<string, string> = {
    Deprecation: `@${since / 1000}`,
    Sunset: new Date(sunset + DAY_MS - 1000).toUTCString(),
  };
  if (notice.successor) headers.Link = `<${notice.successor}>; rel="successor-version"`;
  return headers;
}

/**
 * A Fastify `onRequest` hook that marks every response of a route as deprecated:
 * `app.get('/api/v1/old', { onRequest: deprecated({ since, sunset, successor }) }, handler)`.
 * Validates the dates once, when the route is registered.
 */
export function deprecated(notice: Deprecation) {
  const headers = deprecationHeaders(notice);
  return async (_req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    reply.headers(headers);
  };
}
