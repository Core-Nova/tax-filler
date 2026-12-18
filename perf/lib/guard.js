// Pure guards (no k6 import): a load script only ever runs against a stack the owner controls, with synthetic accounts.

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|[^/]*\.localhost|[^/]*\.test)$/;

/** Host (no port) of a URL, lower case; throws on a string that is not an http(s) URL. */
export function hostOf(url) {
  const m = /^https?:\/\/(\[[^\]]+\]|[^/:?#]+)/i.exec(url || '');
  if (!m) throw new Error(`not an http(s) URL: ${url}`);
  return m[1].toLowerCase();
}

/**
 * Local hosts and the reserved .localhost and .test names pass; any other host must be named in `allowed` (a comma list,
 * LOAD_ALLOW_HOST), which is the owner saying "this is my stack".
 */
export function assertOwnedTarget(url, allowed) {
  const host = hostOf(url);
  if (LOCAL.test(host)) return host;
  const names = (allowed || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (names.includes(host)) return host;
  throw new Error(
    `${host} is not a local stack: load is only run against a stack the owner controls (set LOAD_ALLOW_HOST=${host} to confirm it is)`,
  );
}

/** Synthetic accounts only: the address must be on a reserved test domain (RFC 2606 / 6761). */
export function assertSyntheticEmail(email) {
  if (!/@([a-z0-9-]+\.)*(example\.(test|com|org|net)|test|localhost|invalid)$/i.test(email || '')) {
    throw new Error(
      'load accounts must be on a reserved test domain (for example example.test), never a real address',
    );
  }
  return email;
}

/** A comma list from the environment, trimmed, empty entries dropped. */
export function listOf(value) {
  return (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
