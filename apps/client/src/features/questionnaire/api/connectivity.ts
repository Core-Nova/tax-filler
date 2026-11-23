/** Calls `onOnline` each time the device gets its connection back (web: the window `online` event). Returns the unsubscribe. */
export function subscribeOnline(onOnline: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener('online', onOnline);
  return () => window.removeEventListener('online', onOnline);
}
