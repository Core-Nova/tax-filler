/**
 * The address of a firm screen on the web app, for the "open on a computer" note. On the web it is the page's own
 * origin; on a phone it comes from `EXPO_PUBLIC_WEB_URL` (no personal data, only the path of the screen).
 */
export function webAddress(path: string, origin?: string): string {
  const base = (origin ?? webOrigin()).replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function webOrigin(): string {
  const own = typeof window !== 'undefined' ? window.location?.origin : undefined;
  if (own && own !== 'null') return own;
  return process.env.EXPO_PUBLIC_WEB_URL ?? 'https://taxfiller.localhost';
}
