import { resolveLink } from '../features/links/model/deepLink';

/**
 * expo-router calls this for every address that opens the app on a phone (`taxfiller://...` or a
 * web link the system hands over), at start and while it runs. The route is the one the link
 * parser names; an address it does not know goes through unchanged and lands on the router's own
 * not-found handling.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return resolveLink(path) ?? path;
}
