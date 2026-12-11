import type { LiveEvents } from '../types';

/**
 * No server-sent event client is installed for the phone (React Native has no `EventSource`, and no fetch-stream
 * polyfill is a dependency), so the firm screens poll their lists every 30 seconds instead (`useLiveRefresh`).
 */
export function createNativeLiveEvents(): LiveEvents {
  return { available: false, open: () => () => undefined };
}
