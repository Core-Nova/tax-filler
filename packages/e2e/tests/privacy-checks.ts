/**
 * V10: the pure part of the "no tracking with the consent switch off" check (privacy-no-tracking.spec.ts): which request
 * is first-party, which cookie is essential (read from docs/legal/cookies.yaml, the one list of the app's cookies) and
 * how a failure is worded. No browser here; the logic tests are in privacy-checks.test.ts (`pnpm test:unit`).
 */

/** Schemes that never leave the browser. */
const LOCAL_SCHEMES = new Set(['data:', 'blob:', 'about:']);

/** Scheme, host and port of an address, or null when it is not an address. */
export function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return LOCAL_SCHEMES.has(u.protocol) ? u.protocol : u.origin;
  } catch {
    return null;
  }
}

/** Host name of an address or of an origin, without port. */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** True for data:, blob: and about: addresses and for any address on one of the first-party origins. */
export function isFirstParty(url: string, firstPartyOrigins: readonly string[]): boolean {
  const origin = originOf(url);
  if (origin === null) return false;
  if (LOCAL_SCHEMES.has(origin)) return true;
  const allowed = firstPartyOrigins.map((o) => originOf(o));
  return allowed.includes(origin);
}

/** An address as shown in a failure message: origin and path, never the query string or the fragment. */
export function printable(url: string): string {
  try {
    const u = new URL(url);
    return LOCAL_SCHEMES.has(u.protocol) ? `${u.protocol}…` : `${u.origin}${u.pathname}`;
  } catch {
    return '(unreadable address)';
  }
}

/** The requests that go outside the first-party origins, printable and without repeats. */
export function offendingRequests(
  urls: readonly string[],
  firstPartyOrigins: readonly string[],
): string[] {
  const bad = urls.filter((u) => !isFirstParty(u, firstPartyOrigins)).map(printable);
  return [...new Set(bad)];
}

export interface CookieEntry {
  id: string;
  names: string[];
  category: string;
}

/**
 * Reads the entries of docs/legal/cookies.yaml: `- id:`, `names: [...]` and `category:`. Not a general YAML reader: the
 * file keeps those three on one line each (scripts/legal-cookies.mjs checks the file), and e2e has no YAML dependency.
 */
export function parseCookieRegistry(yamlText: string): CookieEntry[] {
  const entries: CookieEntry[] = [];
  let current: CookieEntry | null = null;
  for (const line of yamlText.split(/\r?\n/)) {
    const id = /^ {2}- id:\s*(\S+)/.exec(line);
    if (id) {
      current = { id: id[1]!, names: [], category: '' };
      entries.push(current);
      continue;
    }
    const names = /^ {4}names:\s*\[(.*)\]\s*$/.exec(line);
    if (current && names) {
      current.names = [...names[1]!.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]!);
      continue;
    }
    const category = /^ {4}category:\s*(\S+)/.exec(line);
    if (current && category) current.category = category[1]!;
  }
  return entries;
}

/** Names of the cookies the registry marks essential (a name may end in `*` to mean any suffix). */
export function essentialCookieNames(entries: readonly CookieEntry[]): string[] {
  return entries.filter((e) => e.category === 'essential').flatMap((e) => e.names);
}

const SECURE_PREFIXES = ['__Host-', '__Secure-'];
const withoutPrefix = (name: string): string =>
  SECURE_PREFIXES.reduce((n, p) => (n.startsWith(p) ? n.slice(p.length) : n), name);

/** Whether a cookie name is one of the listed names: exact, `*` as wildcard suffix, and with or without `__Host-`/`__Secure-`. */
export function isListedCookie(name: string, listed: readonly string[]): boolean {
  const bare = withoutPrefix(name);
  return listed.some((entry) => {
    const entryBare = withoutPrefix(entry);
    if (entry.endsWith('*')) return bare.startsWith(entryBare.slice(0, -1));
    return entryBare === bare;
  });
}

export interface CookieLike {
  name: string;
  domain: string;
}

/** Host of a cookie's domain attribute (a leading dot means "and subdomains"). */
const cookieHost = (domain: string): string => domain.replace(/^\./, '');

/** One line per cookie that is not essential, or that is set for a host outside the first-party hosts. */
export function cookieProblems(
  cookies: readonly CookieLike[],
  essentialNames: readonly string[],
  firstPartyHosts: readonly string[],
): string[] {
  const problems: string[] = [];
  for (const c of cookies) {
    if (!isListedCookie(c.name, essentialNames)) {
      problems.push(`${c.name} (${c.domain}): not an essential cookie of docs/legal/cookies.yaml`);
    }
    if (!firstPartyHosts.includes(cookieHost(c.domain))) {
      problems.push(`${c.name} (${c.domain}): set for a host that is not first-party`);
    }
  }
  return problems;
}

/** The keys that are in the storage but not in the allow list. */
export function unexpectedKeys(keys: readonly string[], allowed: readonly string[]): string[] {
  return keys.filter((k) => !allowed.includes(k));
}

/** The failure text: what was wrong, on which page, as a list. */
export function failureMessage(what: string, where: string, lines: readonly string[]): string {
  return `${what} on ${where}:\n  ${lines.join('\n  ')}`;
}
