/**
 * OP01 (Y12): what a metric label may hold. Mirrors libs/web `MetricTagGuard` (Kotlin services) so every service's
 * series follow one rule (deploy/platform/monitoring/README.md, "What a service's metrics may carry"):
 *
 * - `route` is a Fastify route template (`/api/v1/cases/:caseId`) or a fixed word (`NOT_FOUND`, `UNKNOWN`); a literal
 *   segment of a template that looks like an id becomes `{}`.
 * - `method` is one of the HTTP methods, else `OTHER` (a client may send any token).
 * - Any label value that looks like an e-mail address, a UUID or a run of six or more digits becomes `redacted`.
 */
export const REDACTED = 'redacted';
export const NOT_FOUND = 'NOT_FOUND';
export const UNKNOWN = 'UNKNOWN';
const ID_SEGMENT = '{}';
const OTHER = 'OTHER';
const MAX_SEGMENT = 40;
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'TRACE']);
const FIXED = new Set([NOT_FOUND, UNKNOWN]);

const EMAIL = /[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/;
const UUID = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;
const LONG_NUMBER = /[0-9]{6,}/;
/** A literal path segment that cannot be an id: letters, `_`, `-`, at most two trailing digits (`v1`), an extension. */
const WORD = /^\.?[A-Za-z][A-Za-z_-]*[0-9]{0,2}(\.[A-Za-z]{1,5})?$/;
/** A Fastify parameter (`:caseId`, `:n.png`) or wildcard. */
const PLACEHOLDER = /^(:[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z]{1,5})?|\*)$/;

/** True for an e-mail address, a UUID or a long number: values no label may hold. */
export function looksPersonal(value: string): boolean {
  return EMAIL.test(value) || UUID.test(value) || LONG_NUMBER.test(value);
}

/** A route template with every literal segment that is not a plain word turned into `{}`. */
export function routeTemplate(path: string): string {
  return path
    .split('/')
    .map((segment) =>
      segment === '' ||
      PLACEHOLDER.test(segment) ||
      (segment.length <= MAX_SEGMENT && WORD.test(segment))
        ? segment
        : ID_SEGMENT,
    )
    .join('/');
}

/** The `route` label: the template Fastify matched, `NOT_FOUND` when none did. */
export function routeLabel(template: string | undefined): string {
  if (template === undefined || template === '' || template === '*') return NOT_FOUND;
  if (FIXED.has(template)) return template;
  return template.startsWith('/') ? guardValue(routeTemplate(template)) : UNKNOWN;
}

export function methodLabel(method: string): string {
  const upper = method.toUpperCase();
  return METHODS.has(upper) ? upper : OTHER;
}

/** Any other label value: itself, or `redacted` when it looks personal. */
export function guardValue(value: string): string {
  return looksPersonal(value) ? REDACTED : value;
}

/** `2xx`, `5xx`, ... for a status code; `UNKNOWN` for anything else. */
export function statusLabel(status: number): string {
  return Number.isInteger(status) && status >= 100 && status <= 599 ? String(status) : UNKNOWN;
}
