/** The parts of a public DSN (`https://<publicKey>@<host>[/<path>]/<projectId>`) the store call needs. */
export interface ParsedDsn {
  base: string;
  publicKey: string;
  projectId: string;
}

/** The DSN's parts, or null when it is empty, malformed or not https/http (the app then reports nothing). */
export function parseDsn(dsn: string | undefined): ParsedDsn | null {
  const trimmed = (dsn ?? '').trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  const segments = url.pathname.split('/').filter(Boolean);
  const projectId = segments.pop();
  const okScheme = url.protocol === 'https:' || url.protocol === 'http:';
  // a DSN with a password is a secret one (the old Sentry form); a public one has the key only
  if (!okScheme || !url.username || url.password || !projectId || !/^\d+$/.test(projectId)) {
    return null;
  }
  const path = segments.length ? `/${segments.join('/')}` : '';
  return { base: `${url.protocol}//${url.host}${path}`, publicKey: url.username, projectId };
}

/** The store endpoint; the key travels in the query so that the call is a simple cross-origin request. */
export function storeUrl(dsn: ParsedDsn): string {
  return `${dsn.base}/api/${dsn.projectId}/store/?sentry_version=7&sentry_key=${encodeURIComponent(dsn.publicKey)}`;
}
