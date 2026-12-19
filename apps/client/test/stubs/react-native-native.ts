import { Appearance as WebAppearance, Platform as WebPlatform } from 'react-native-web';

export * from 'react-native-web';

/**
 * The native project's `react-native`: the web implementation of the components (nothing here runs on a device), but
 * `Platform` reports a phone. `Platform.OS` is writable so a test can switch between 'android' and 'ios'.
 */
export const Platform = {
  ...WebPlatform,
  OS: 'android' as 'android' | 'ios',
  select: <T>(spec: { android?: T; ios?: T; native?: T; default?: T }): T | undefined =>
    spec[Platform.OS] ?? spec.native ?? spec.default,
};

/** Native packages ask for their native module by name; under Node there is none. */
export const TurboModuleRegistry = {
  get: (): null => null,
  getEnforcing: (): Record<string, never> => ({}),
};

/** A phone can be told which colour scheme to use; the browser build of the library cannot. */
export const Appearance = {
  ...WebAppearance,
  schemeSet: [] as (string | null | undefined)[],
  setColorScheme(scheme: string | null | undefined): void {
    Appearance.schemeSet.push(scheme);
  },
};
