import { useSyncExternalStore } from 'react';

/**
 * Who answers "?": the root's taxpayer dialog, unless a screen with its own shortcut list (the firm frame, AF46) has
 * claimed the key. One counter, no storage.
 */
let claims = 0;
const listeners = new Set<() => void>();

function changed(by: number): void {
  claims += by;
  listeners.forEach((l) => l());
}

/** Takes "?" away from the root dialog; the returned function gives it back. */
export function claimHelp(): () => void {
  changed(1);
  return () => changed(-1);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while nobody has claimed "?". */
export function useHelpFree(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => claims === 0,
    () => true,
  );
}
