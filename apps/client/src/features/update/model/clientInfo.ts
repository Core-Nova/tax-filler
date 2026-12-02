import Constants from 'expo-constants';
import { Platform as NativePlatform } from 'react-native';

export type Platform = 'ios' | 'android' | 'web';

/** The app version of app.json (`expo.version`) and the platform; sent with every request (PV16). */
export function clientInfo(): { version: string; platform: Platform } {
  const os = NativePlatform.OS;
  const platform: Platform = os === 'ios' || os === 'android' ? os : 'web';
  return { version: Constants.expoConfig?.version ?? '0.0.0', platform };
}
