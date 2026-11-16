import { FLAG_DEFINITIONS, type FlagKey, isFlagKey } from './definitions';

/**
 * Where flag values live in the app: what the BFF last said (`remote`) and test overrides. A tiny
 * external store, so `useFlag` works without a provider and screens re-render when values arrive.
 */
const remote = new Map<FlagKey, boolean>();
const overrides = new Map<FlagKey, boolean>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribeToFlags(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Overrides for tests and local experiments; never set in production code. */
export function setFlagOverride(key: FlagKey, value: boolean | undefined): void {
  if (value === undefined) overrides.delete(key);
  else overrides.set(key, value);
  notify();
}

/** Replaces the values the BFF sent; unknown keys and non-boolean values are ignored. */
export function setRemoteFlags(values: Record<string, unknown>): void {
  remote.clear();
  for (const [key, value] of Object.entries(values)) {
    if (isFlagKey(key) && typeof value === 'boolean') remote.set(key, value);
  }
  notify();
}

/** An override when set, else the BFF's value, else the static default. */
export function flagValue(key: FlagKey): boolean {
  return overrides.get(key) ?? remote.get(key) ?? FLAG_DEFINITIONS[key].default;
}
