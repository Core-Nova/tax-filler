import type { PortalJoined } from '../../../api/client';

/** What the person sees after accepting a portal invitation. */
export type JoinedView = 'open' | 'signInAgain' | 'notReady' | 'otherActive';

/**
 * The page for an acceptance. `ready` false: accepted, but the firm has not taken it over yet. `active` false: the
 * person is a contact now but another workspace is still their active one (offer the switch). `tokenRefreshed`
 * false with everything else fine: the session could not be renewed, so signing in again opens the portal.
 */
export function viewOf(joined: PortalJoined): JoinedView {
  if (!joined.ready) return 'notReady';
  if (!joined.active) return 'otherActive';
  return joined.tokenRefreshed ? 'open' : 'signInAgain';
}

/** The problem codes of a switch that mean "the firm has not made me a contact yet" rather than a failure. */
export const NOT_YET = 'firm_not_found';
