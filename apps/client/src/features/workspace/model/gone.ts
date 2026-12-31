import { useSyncExternalStore } from 'react';

// Whether a firm workspace was taken away while the person was in it (kept in memory only, nothing about the firm).
let gone = false;
const listeners = new Set<() => void>();

function set(value: boolean): void {
  gone = value;
  listeners.forEach((listener) => {
    listener();
  });
}

export function markWorkspaceGone(): void {
  set(true);
}

export function dismissWorkspaceGone(): void {
  set(false);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useWorkspaceGone = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => gone,
    () => gone,
  );
