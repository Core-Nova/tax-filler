import { useLiveRefresh } from '../../firm';

const REQUEST = ['request'] as const;

/**
 * Runs `refresh` when the portal stream says `request.changed` (a burst is one refresh; every 30 seconds on a phone,
 * which has no stream). Use it on a screen that shows the return's document lines or anything built from them.
 */
export function usePortalRequestChanged(refresh: () => void): void {
  useLiveRefresh(refresh, REQUEST);
}
