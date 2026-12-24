/**
 * V11: the pure part of the cookie-flag check (cookie-flags.spec.ts): reads a Set-Cookie header and judges a cookie, as
 * the browser holds it or as a response sets it, against the rules of the platform. No browser here; the tests are in
 * cookie-flags.test.ts (`pnpm test:unit`). Names come from docs/legal/cookies.yaml (parseCookieRegistry in
 * privacy-checks.ts), the one list of the cookies, so there is no second list.
 *
 * Rules, for every cookie:
 * - the name is declared: a name of the registry (a trailing `*` means any suffix); nothing else is ever set;
 * - HttpOnly, unless the name is in HTTP_ONLY_EXEMPT (empty: no cookie of the platform is read by script);
 * - SameSite is present and Lax or Strict, never None and never left to the browser default;
 * - on an https address: Secure, and a cookie the registry declares with a `__Host-` form carries that prefix;
 * - a `__Host-` cookie: Secure, Path=/ and no Domain attribute (host-only), because a browser drops it otherwise.
 * On a plain http address the Secure and prefix rules cannot hold (the platform names its cookies without `__Host-` and
 * sets them without Secure there, on purpose); `httpsRulesApply` says which of the two runs.
 */

/** Cookies script may read: name to the reason. Empty on purpose; an entry needs a reason a reviewer can check. */
export const HTTP_ONLY_EXEMPT: Readonly<Record<string, string>> = {};

export interface CookieObservation {
  name: string;
  /** Where it was seen: "context" or the response path (never a query string). */
  source: string;
  httpOnly: boolean;
  secure: boolean;
  /** As given: "Lax", "Strict", "None"; undefined when absent. */
  sameSite: string | undefined;
  path: string | undefined;
  /** The Domain attribute of a header; for a cookie of the browser, its domain. */
  domain: string | undefined;
  /** True for a cookie of the browser context (its domain always shows, as the host), false for a Set-Cookie header. */
  fromBrowser: boolean;
}

/** One Set-Cookie header line as an observation; null when it has no name. Values are dropped on purpose. */
export function parseSetCookie(header: string, source: string): CookieObservation | null {
  const [pair = '', ...attributes] = header.split(';').map((p) => p.trim());
  const eq = pair.indexOf('=');
  const name = (eq < 0 ? pair : pair.slice(0, eq)).trim();
  if (name === '') return null;
  const attr = new Map<string, string>();
  for (const a of attributes) {
    const i = a.indexOf('=');
    attr.set((i < 0 ? a : a.slice(0, i)).trim().toLowerCase(), i < 0 ? '' : a.slice(i + 1).trim());
  }
  return {
    name,
    source,
    httpOnly: attr.has('httponly'),
    secure: attr.has('secure'),
    sameSite: attr.get('samesite'),
    path: attr.get('path'),
    domain: attr.get('domain'),
    fromBrowser: false,
  };
}

/** A cookie of the browser context (Playwright's shape) as an observation. */
export function fromBrowserCookie(c: {
  name: string;
  domain: string;
  path: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
}): CookieObservation {
  return {
    name: c.name,
    source: 'context',
    httpOnly: c.httpOnly,
    secure: c.secure,
    sameSite: c.sameSite,
    path: c.path,
    domain: c.domain,
    fromBrowser: true,
  };
}

/** Whether a name is declared: exact, or a listed `prefix*`. The `__Host-` form and the plain form are different names. */
export function isDeclaredName(name: string, declared: readonly string[]): boolean {
  return declared.some((d) => (d.endsWith('*') ? name.startsWith(d.slice(0, -1)) : d === name));
}

/**
 * The plain names of the registry entries that also have a `__Host-` name (`tf_session` next to `__Host-tf_session`,
 * `identity_session` next to `__Host-identity`): on https the platform must use the prefixed one.
 */
export function plainFormsOfHostCookies(
  entries: readonly { names: readonly string[] }[],
): string[] {
  return entries
    .filter((e) => e.names.some((n) => n.startsWith('__Host-')))
    .flatMap((e) => e.names.filter((n) => !n.startsWith('__Host-')));
}

export interface CookieRules {
  declared: readonly string[];
  /** Names that have a `__Host-` form in the registry and so must not be used in their plain form on https. */
  plainForms: readonly string[];
  /** The address the cookie belongs to is https: the Secure and `__Host-` rules apply. */
  httpsRulesApply: boolean;
}

function hostRuleProblems(c: CookieObservation): string[] {
  const out: string[] = [];
  if (!c.secure) out.push('a __Host- cookie must be Secure');
  if (c.path !== '/') out.push(`a __Host- cookie must have Path=/ (has ${c.path ?? 'none'})`);
  const hasDomain = c.fromBrowser ? (c.domain ?? '').startsWith('.') : c.domain !== undefined;
  if (hasDomain) out.push('a __Host- cookie must have no Domain attribute');
  return out;
}

function httpsProblems(c: CookieObservation, rules: CookieRules): string[] {
  const out: string[] = [];
  if (!c.secure) out.push('not Secure on an https address');
  if (rules.plainForms.includes(c.name)) {
    out.push('declared with a __Host- form, but set without the prefix on an https address');
  }
  return out;
}

/** One line per rule the cookie breaks, names and flags only, never a value. Empty when it is fine. */
export function cookieFlagProblems(c: CookieObservation, rules: CookieRules): string[] {
  const out: string[] = [];
  if (!isDeclaredName(c.name, rules.declared))
    out.push('not a cookie declared in docs/legal/cookies.yaml');
  if (!c.httpOnly && !(c.name in HTTP_ONLY_EXEMPT)) out.push('not HttpOnly');
  const site = c.sameSite?.toLowerCase();
  if (site !== 'lax' && site !== 'strict')
    out.push(`SameSite is ${c.sameSite ?? 'missing'}, must be Lax or Strict`);
  if (c.name.startsWith('__Host-')) out.push(...hostRuleProblems(c));
  if (rules.httpsRulesApply) out.push(...httpsProblems(c, rules));
  return out.map((p) => `${c.name} (${c.source}): ${p}`);
}

/** Problems of many observations, the same cookie seen again with the same problem listed once. */
export function allCookieProblems(
  observed: readonly CookieObservation[],
  rules: CookieRules,
): string[] {
  return [...new Set(observed.flatMap((c) => cookieFlagProblems(c, rules)))];
}

/** Names and flags of the cookies, for the report: never a value. */
export function describeCookies(observed: readonly CookieObservation[]): string {
  const seen = new Set<string>();
  for (const c of observed) {
    seen.add(
      `${c.name}[httpOnly=${String(c.httpOnly)},secure=${String(c.secure)},sameSite=${c.sameSite ?? 'missing'},path=${c.path ?? 'none'}${c.domain && !c.fromBrowser ? ',domain=set' : ''}]`,
    );
  }
  return [...seen].sort((a, b) => a.localeCompare(b)).join(' ');
}
