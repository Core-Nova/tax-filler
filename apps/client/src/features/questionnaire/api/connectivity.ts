/** Calls `onOnline` each time the device gets its connection back (web: the window `online` event). Returns the unsubscribe. */
export function subscribeOnline(onOnline: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener('online', onOnline);
  return () => window.removeEventListener('online', onOnline);
}

/** Calls `onChange(true|false)` whenever the device goes online or offline (web: `online` and `offline` events). */
export function subscribeConnection(onChange: (online: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handlers = { on: () => onChange(true), off: () => onChange(false) };
  window.addEventListener('online', handlers.on);
  window.addEventListener('offline', handlers.off);
  return () => {
    window.removeEventListener('online', handlers.on);
    window.removeEventListener('offline', handlers.off);
  };
}
