import type { Workspace } from '@taxfiller/api-types';
import { useSyncExternalStore } from 'react';

/** The switcher shows only when the person has more than one workspace to open. */
export const isSwitchable = (items: readonly Workspace[]): boolean => items.length > 1;

/** Where a workspace opens: the firm tabs for a member, the portal tabs for a client portal contact. */
export const routeOf = (workspace: Pick<Workspace, 'kind'>): '/firm' | '/portal' =>
  workspace.kind === 'portal' ? '/portal' : '/firm';

/** The name to show for a workspace; an unnamed one is a generic word, never an id. */
export const nameOf = (workspace: Workspace, fallback: string): string =>
  workspace.name.trim() === '' ? fallback : workspace.name;

// A counter that goes up every time the person switches workspace. The firm and portal areas use it as the `key` of
// their shell, so everything loaded for the previous workspace is dropped and read again for the new one.
let epoch = 0;
const listeners = new Set<() => void>();

/** Drops everything the screens loaded for the previous workspace (called after a switch). */
export function bumpWorkspaceEpoch(): void {
  epoch += 1;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The current counter; changes after a switch. */
export const useWorkspaceEpoch = (): number =>
  useSyncExternalStore(
    subscribe,
    () => epoch,
    () => epoch,
  );
