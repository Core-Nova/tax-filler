/**
 * Feature flags for the client, read through one function so the source can change later.
 *
 * TODO(X06, X08): replace the static map with the shared flag client (packages/flags) that
 * reads the evaluated flags from the BFF; call sites stay `useFlag('area.behaviour')`.
 * Flags never decide authorization or tax rules.
 */
export interface FlagDefinition {
  /** Value used until the flag client exists. */
  default: boolean;
  owner: string;
  description: string;
  /** ISO date after which the flag must be gone (tests fail past it). */
  removeBy: string;
}

export const FLAG_DEFINITIONS = {
  'questionnaire.guide': {
    default: true,
    owner: 'client',
    description: 'Mara the guide: avatar, guide lines and the greeting on the questionnaire',
    removeBy: '2027-03-31',
  },
} as const satisfies Record<string, FlagDefinition>;

export type FlagKey = keyof typeof FLAG_DEFINITIONS;

/** Overrides for tests and local experiments; never set in production code. */
const overrides = new Map<FlagKey, boolean>();

export function setFlagOverride(key: FlagKey, value: boolean | undefined): void {
  if (value === undefined) overrides.delete(key);
  else overrides.set(key, value);
}

/** The value of a flag: an override when set, else the static default. */
export function flagValue(key: FlagKey): boolean {
  return overrides.get(key) ?? FLAG_DEFINITIONS[key].default;
}

export function useFlag(key: FlagKey): boolean {
  return flagValue(key);
}
