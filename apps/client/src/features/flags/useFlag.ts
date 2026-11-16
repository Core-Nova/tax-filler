/**
 * Feature flags for the client, read through one function so call sites stay
 * `useFlag('area.behaviour')`. Values come from the BFF (`GET /api/v1/flags`, loaded by the app
 * providers); until they arrive, offline, or when the BFF is down, the static defaults in
 * `model/definitions.ts` apply. Flags never decide authorization or tax rules.
 */
import { useSyncExternalStore } from 'react';
import { type FlagKey, FLAG_DEFINITIONS } from './model/definitions';
import { flagValue, setFlagOverride, subscribeToFlags } from './model/flagStore';

export { FLAG_DEFINITIONS, flagValue, setFlagOverride };
export type { FlagKey };
export type { FlagDefinition } from './model/definitions';

export function useFlag(key: FlagKey): boolean {
  return useSyncExternalStore(
    subscribeToFlags,
    () => flagValue(key),
    () => flagValue(key),
  );
}
