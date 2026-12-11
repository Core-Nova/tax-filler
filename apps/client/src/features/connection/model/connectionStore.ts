import { useSyncExternalStore } from 'react';

/** Whether the app can reach the server right now: fed by the request layer and by the device's own signal. */
let online = true;
const listeners = new Set<() => void>();

export function setOnline(next: boolean): void {
  if (next === online) return;
  online = next;
  listeners.forEach((l) => l());
}

export function isOnline(): boolean {
  return online;
}

export function subscribeStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeStatus, isOnline, () => true);
}
